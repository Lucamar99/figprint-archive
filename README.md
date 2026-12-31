# FigPrint Archive

A free, searchable archive of **complete minifigures and printed parts**
(LDraw / BrickLink Studio), contributed by the community. Searching and
downloading need no account; uploading needs a free account and every
submission is moderated before publication.

> Status: first local version, not deployed yet. The catalogue contains
> **4 clearly labelled DEMO records**: Emmet Brickowski (The LEGO Movie,
> set 70803) assembled from official LDraw library parts — complete figure
> plus printed head, torso and legs — CC BY 4.0, LDraw authors credited in
> each record. They are demonstration records, not user uploads.

## Architecture (built to survive free tiers)

```
Visitor ──► Next.js site (Vercel free) ──► catalogue generated from archive/
Contributor ──► Supabase Auth (magic link) ──► /api/upload (server validation)
            ──► Supabase private Storage + submissions table (pending)
Moderator ──► /moderation approve ──► archive export ──► GitHub repo (durable)
```

- **GitHub is the durable archive.** Approved models live in `archive/`
  (one folder per model: `metadata.json` + files, SHA-256 for every file).
  The site is generated from `archive/index.json`, so the catalogue can be
  rebuilt anywhere even if a host disappears.
- **Supabase is only the inbox** (auth + staging + moderation queue).
  Nothing public depends on it; if it vanished, only pending submissions
  would be lost.
- **Deduplication:** shared printed components (same head/torso/legs in many
  minifigures) are stored once and referenced from each minifigure's
  `components[]` by stable `ref` + `sha256`. Uploads are deduplicated by
  SHA-256 (unique index), so identical files cannot be submitted twice.
- **Originals vs derivatives:** the approved original print texture (PNG) and
  source model are kept as submitted. GLB previews and resized texture
  derivatives (max 512/1024px WebP/PNG) are generated, declare
  `derivedFrom`/`regenerable`, and can be dropped and rebuilt.
- **Sharding:** metadata carries `theme` and `year`; when the archive grows,
  folders can split as `archive/models/<theme>/<year>/<slug>/` (or one repo
  per theme) without changing the data format. See `archive/README.md`.

## Real sizes & capacity (measured on an existing local part library)

| Part | Median | p90 | Max |
|---|---|---|---|
| Heads | 9.6 KB | 66.4 KB | ~1 MB |
| Torsos | 1.2 KB | 58.7 KB | 690 KB |
| Legs | 1 KB | 20.8 KB | — |
| Hair/hats | 6.4 KB | 211.6 KB | ~1.1 MB |
| Print textures (PNG, 457 files) | 16.9 KB | 692.2 KB | 1.73 MB |

A realistic complete package is **0.5–3 MB** before deduplication, and much
less on average once shared components/textures are referenced instead of
copied. Therefore:

- **GitHub archive (~1 GB comfortable per repo):** roughly **300–2,000
  packages** depending on texture weight and deduplication (median-heavy
  collections trend to the high end; every package at the 3 MB worst case
  still fits ~330). Shard by theme/year before that.
- **Supabase staging (1 GB free storage):** only the moderation queue lives
  there. At the hard caps below, worst case per user is 50 MB pending, so
  ~20 users could fill it *if all maxed out simultaneously* — moderation
  draining the queue (approve → move to GitHub → delete staging) keeps real
  usage far lower. Monitor and pause uploads if it ever approaches the cap.
- **Upload limits (hard, enforced in API + SQL):** 5 MB/file, 10 MB/package,
  6 files/submission, 5 pending submissions/user, 50 MB pending/user.
  ZIP is not accepted in v1 (contents can't be fully inspected safely yet);
  accepted: `.ldr .mpd .dat .io .glb .png`, checked by extension, MIME,
  magic bytes (glTF/PK/PNG), LDraw line validity, executable/script rejection,
  sanitised names, SHA-256 dedupe.

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000 — catalogue + demo, uploads "not configured"
npm test             # Vitest unit tests
npm run lint && npm run typecheck && npm run build
node scripts/archive.mjs validate   # check archive metadata/files/hashes
node scripts/archive.mjs sync       # refresh size/sha256 after adding files
node scripts/archive.mjs index      # regenerate archive/index.json
LDRAW_LIBRARY=/path/to/ldraw node scripts/build-demo-figure.mjs  # rebuild demo GLB/LDR from official LDraw parts
node scripts/render-card-previews.mjs  # re-render card preview.png files from the GLBs (headless Chromium)
```

## Go online (exact steps for Luca — nothing done yet, all free)

1. **GitHub:** create an empty repository (e.g. `minifigure-archive`), push
   this folder. This repo *is* the archive + site source. Enable the CI
   workflow (it runs on push/PR). Optional mirror/backup: add a second remote
   (e.g. Codeberg/GitLab) and push there too; `archive/` alone is a complete
   backup of the catalogue.
2. **Supabase:** create a free project, then in the SQL editor run
   `supabase/migrations/20261231000000_init.sql` (tables, RLS, quotas, private
   `submissions` bucket + storage policies). In Auth settings enable Email
   (magic link) and add your site URL to redirect URLs. Sign up once with
   your email, then promote yourself:
   `update public.profiles set role='admin' where id=(select id from auth.users where email='YOU@example.com');`
3. **Vercel:** import the GitHub repo (framework auto-detected). Set env vars
   from `.env.example`: `NEXT_PUBLIC_SITE_URL` (your final URL),
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   **Never** put the service-role key in the client or in `NEXT_PUBLIC_*`;
   the app doesn't need it (RLS + user JWT). Deploy.
4. **First real model:** upload via the site → approve in `/moderation` →
   download the archive export, put the files + `metadata.json` in
   `archive/models/<slug>/`, run `archive.mjs sync && archive.mjs index`,
   commit and push (Vercel redeploys). Remove the demo records when real
   content replaces them.
5. Before public launch: pin GitHub Actions to commit SHAs (see TODO in
   `.github/workflows/ci.yml`), decide the final name/domain, add a WAF/
   platform rate limit (the in-memory limiter is per-instance on serverless),
   and re-check current free-tier limits of GitHub/Supabase/Vercel.

## Security notes

- RLS on every table; owner/moderator policies; private storage bucket with
  per-user folder policies; quota trigger in Postgres as the hard stop.
- Security headers + CSP in `next.config.ts`; upload API re-validates
  everything server-side and returns generic errors (no internal leaks).
- Auth is email magic link (no passwords to store). Account only for upload.

## Not verified yet (needs real services)

- Supabase Auth/Storage/RLS behaviour, magic-link emails, moderation against
  a live database, Vercel deployment, and free-tier limits as of launch day.
- GLB generation from real LDraw/Studio submissions (v1 accepts a contributor
  GLB preview; automatic conversion is a later step), texture derivative
  generation pipeline, and archive sharding loader.
