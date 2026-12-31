# Portable archive format

The catalogue is generated from this folder, so it survives any host:
copy `archive/` anywhere and the site (or any future tool) can rebuild.

```
archive/
  index.json                 generated: node scripts/archive.mjs index
  models/
    <slug>/
      metadata.json          title, character, codes, author, licence, files+sha256
      *.ldr / *.mpd / *.io   contributor source model (authoritative)
      *.png                  approved original print texture (kept as submitted)
      preview.glb            GENERATED derivative (regenerable, may be dropped)
      *-512.webp             GENERATED texture derivative (max 512/1024px)
```

Rules:
- **Shared components are referenced, not copied.** A printed head/torso/legs
  reused by many minifigures is stored once; each minifigure's `components[]`
  points to it with `ref` (stable id, e.g. `component:demo-emmet-head`) and
  its `sha256`. Deduplication is by content hash + part code.
- **Originals vs derivatives.** The approved original texture and source model
  are kept as submitted. GLB previews and resized/compressed texture
  derivatives declare `derivedFrom` + `regenerable: true`; they can be deleted
  and rebuilt, so they never bloat backups.
- **Validation:** `node scripts/archive.mjs validate` checks metadata, file
  presence, sizes and SHA-256. `sync` refreshes size/hash after adding files.
- **Sharding when it grows:** metadata already carries `theme` and `year`, so
  the folder can be split without changing the format, e.g.
  `archive/models/<theme>/<year>/<slug>/` (or one Git repo per theme) once the
  archive approaches GitHub size limits. The v1 loader reads the flat layout;
  sharding is a loader change, not a data migration.
