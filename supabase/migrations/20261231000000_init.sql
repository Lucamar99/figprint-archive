-- FigPrint Archive: upload staging + moderation inbox.
-- Supabase is ONLY the inbox; approved models live in the portable GitHub archive.
-- Quotas are hard limits that keep the project inside free tiers:
--   max 5 pending submissions / user, max 10 MB package, max 5 MB single file.

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role text not null default 'contributor' check (role in ('contributor', 'moderator', 'admin')),
  created_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  character text not null check (char_length(character) between 1 and 200),
  part_type text not null check (part_type in
    ('complete-minifigure', 'torso', 'head', 'legs', 'other-printed-part')),
  theme text not null check (char_length(theme) between 1 and 200),
  set_number text check (set_number ~ '^[\w.\- ]{1,40}$'),
  bricklink_code text check (bricklink_code ~ '^[\w.\- ]{1,40}$'),
  rebrickable_code text check (rebrickable_code ~ '^[\w.\- ]{1,40}$'),
  ldraw_code text check (ldraw_code ~ '^[\w.\- ]{1,40}$'),
  license text not null check (license in ('CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0')),
  description text not null check (char_length(description) between 1 and 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  total_bytes bigint not null check (total_bytes > 0 and total_bytes <= 10485760), -- 10 MB package
  moderator_note text check (char_length(moderator_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index submissions_owner_status_idx on public.submissions (owner_id, status);
create index submissions_status_created_idx on public.submissions (status, created_at);

create table public.submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (file_name !~ '[/\\]' and char_length(file_name) <= 120),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880), -- 5 MB/file
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  content_type text not null check (char_length(content_type) <= 100),
  created_at timestamptz not null default now()
);
create index submission_files_submission_idx on public.submission_files (submission_id);
-- Deduplication: the same file content can be submitted only once, ever.
-- Shared components are referenced by hash/code in the archive, not re-uploaded.
create unique index submission_files_sha256_unique on public.submission_files (sha256);

-- Role helper (security definer so RLS policies can read profiles safely).
create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('moderator', 'admin'));
$$;

-- Quota enforcement in the database (the API checks too; this is the hard stop).
create or replace function public.enforce_submission_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare pending_count int; pending_bytes bigint;
begin
  select count(*), coalesce(sum(total_bytes), 0) into pending_count, pending_bytes
  from public.submissions where owner_id = new.owner_id and status = 'pending';
  if pending_count >= 5 then
    raise exception 'quota: at most 5 pending submissions per account';
  end if;
  if pending_bytes + new.total_bytes > 52428800 then -- 50 MB pending / user
    raise exception 'quota: pending uploads would exceed 50 MB per account';
  end if;
  return new;
end $$;
create trigger submissions_quota before insert on public.submissions
  for each row execute function public.enforce_submission_quota();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger submissions_touch before update on public.submissions
  for each row execute function public.touch_updated_at();

-- Auto-create a contributor profile for every new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row Level Security everywhere.
alter table public.profiles enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_files enable row level security;

create policy "profiles: read own or moderator reads all" on public.profiles
  for select using (id = auth.uid() or public.is_moderator());
create policy "profiles: update own display name only" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

create policy "submissions: owner reads own, moderator reads all" on public.submissions
  for select using (owner_id = auth.uid() or public.is_moderator());
create policy "submissions: owner inserts own pending" on public.submissions
  for insert with check (owner_id = auth.uid() and status = 'pending');
create policy "submissions: moderator updates status" on public.submissions
  for update using (public.is_moderator()) with check (public.is_moderator());
create policy "submissions: owner deletes own pending" on public.submissions
  for delete using (owner_id = auth.uid() and status = 'pending');

create policy "files: owner reads own, moderator reads all" on public.submission_files
  for select using (owner_id = auth.uid() or public.is_moderator());
create policy "files: owner inserts own" on public.submission_files
  for insert with check (owner_id = auth.uid());
create policy "files: owner deletes own" on public.submission_files
  for delete using (owner_id = auth.uid());

-- Private storage bucket for staged uploads (never public).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submissions', 'submissions', false, 5242880,
        array['text/plain', 'application/octet-stream', 'application/zip',
              'model/gltf-binary', 'image/png'])
on conflict (id) do nothing;

-- Objects live under "<user-id>/<submission-id>/<file>".
create policy "storage: owner uploads into own folder" on storage.objects
  for insert with check (bucket_id = 'submissions'
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage: owner or moderator reads" on storage.objects
  for select using (bucket_id = 'submissions'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_moderator()));
create policy "storage: owner deletes own" on storage.objects
  for delete using (bucket_id = 'submissions'
    and (storage.foldername(name))[1] = auth.uid()::text);
