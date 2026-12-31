# FigPrint Archive — Implementation Plan

> Working title only; Luca has not chosen the final name.

**Goal:** A free, durable archive of complete LEGO minifigures and printed parts, searchable without an account, with moderated uploads staged in Supabase and approved models published to a portable GitHub archive.

**Architecture:** Next.js + TypeScript. Public catalogue is generated from `archive/` (JSON metadata + model folders) so it survives any host. Supabase is only the upload/moderation inbox (Auth + Postgres + private Storage); approved submissions are exported into the archive format. No external account, repo, deployment or spending in this local phase.

**Tech Stack:** Next.js App Router, TypeScript, Three.js GLB viewer (lazy), Vitest, ESLint, Supabase JS (env-gated), SQL migrations with RLS.

## Global constraints
- Zero cost: hard quotas block uploads before paid thresholds; no service-role key in client.
- English UI; account required only to upload; search/download public.
- Scope: complete minifigures and printed parts only.
- Demo data clearly labelled; no invented real models/attributions.
- Upload validation server-side: extension, MIME, size, magic/content checks; no executables.
- Without Supabase env vars, upload page honestly shows "not configured".

## Tasks
1. Install/adapt 11 approved skills; verify via skill_search.
2. Scaffold app, design system, catalogue types + archive validator/generator + tests.
3. Search/home, filters, model detail, downloads, GLB viewer + fallback.
4. Upload validation (pure, tested), Supabase env-gated integration, SQL/RLS/storage policies.
5. Moderation flow local implementation: pending → approved/rejected → archive export.
6. Security headers, SEO, accessibility, responsive polish.
7. README/setup/backup docs; lint/typecheck/test/build; local browser desktop+mobile screenshots inspected.

## Status 2026-12-31 — first local version built
- Done: Next.js 16.5.3 + TS App Router; search home (URL state, filters
  character/set/code/type/theme, empty state); model pages (metadata, JSON-LD,
  downloads, components); portable `archive/` + validate/sync/index scripts;
  4 DEMO records: Emmet Brickowski (70803) from official LDraw parts
  (complete/head/torso/legs, CC BY 4.0, authors credited) with
  procedural original GLB preview (Three.js lazy viewer, keyboard, fallback);
  upload page/API with strict validation (ext/MIME/magic/LDraw/executables,
  5 MB/file, 10 MB/package, quotas, SHA-256 dedupe, no ZIP in v1), honest
  "not configured" state without Supabase env, magic-link auth when configured;
  moderation (local demo queue + role-gated real queue, approve/reject,
  archive export JSON); Supabase SQL migration (profiles/submissions/files,
  RLS, private bucket, quota trigger); security headers/CSP, sitemap/robots,
  a11y (skip link, focus, labels, reduced motion, 44px targets); CI workflow
  (actions on major tags, SHA pinning TODO); README with setup + capacity.
- Real-size decisions incorporated: shared components referenced by ref+hash
  (dedup), original texture kept + generated derivatives (GLB/WebP
  regenerable), 10 MB package cap, capacity estimates from measured part
  sizes, theme/year sharding documented in archive/README.md.
- Verified locally: 16 Vitest tests, lint, typecheck, production build,
  archive validation; headless Chromium screenshots desktop 1440 + mobile 390
  (home/model/upload/moderation), zero console errors, zero horizontal
  overflow after fix; GLB visibly renders; search filter, empty state and
  demo moderation approve/export exercised in browser.
- Not verified / not done: no Supabase project, GitHub repo, Vercel deploy or
  accounts created (per instructions); live auth/storage/RLS untested; final
  name chosen by Luca: FigPrint Archive.
