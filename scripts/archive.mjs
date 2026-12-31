// Portable archive tooling, no dependencies.
//   node scripts/archive.mjs validate   check every archive/models/*/metadata.json + files (sha256, size)
//   node scripts/archive.mjs sync       refresh sizeBytes/sha256 in metadata from the files on disk
//   node scripts/archive.mjs index      validate, then write archive/index.json (what the site reads)
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modelsDir = join(root, "archive", "models");
const PART_TYPES = ["complete-minifigure", "torso", "head", "legs", "other-printed-part"];
const FORMATS = ["ldr", "mpd", "dat", "io", "glb", "png", "webp"];

export function sha256(buf) { return createHash("sha256").update(buf).digest("hex"); }

export function validateModel(m, dir) {
  const errors = [];
  const req = (k) => { if (typeof m?.[k] !== "string" || !m[k].trim()) errors.push(`${k} is required`); };
  ["slug", "title", "character", "theme", "author", "license", "description", "createdAt"].forEach(req);
  if (m?.slug && !/^[a-z0-9][a-z0-9-]*$/.test(m.slug)) errors.push("slug must be lowercase kebab-case");
  if (!PART_TYPES.includes(m?.partType)) errors.push(`partType invalid: ${m?.partType}`);
  if (!["demo", "unverified", "community-checked", "verified"].includes(m?.verification))
    errors.push("verification invalid");
  if (m?.demo && m?.verification !== "demo") errors.push('demo models must have verification "demo"');
  if (!Array.isArray(m?.files) || m.files.length === 0) errors.push("at least one file is required");
  for (const f of m?.files ?? []) {
    if (!f.name || /[\\/]/.test(f.name)) { errors.push(`bad file name ${f.name}`); continue; }
    if (!FORMATS.includes(f.format)) errors.push(`${f.name}: invalid format ${f.format}`);
    const p = join(dir, f.name);
    if (!existsSync(p)) { errors.push(`${f.name}: missing on disk`); continue; }
    const buf = readFileSync(p);
    if (f.sizeBytes !== buf.length) errors.push(`${f.name}: sizeBytes ${f.sizeBytes} != ${buf.length} (run archive:sync)`);
    if (f.sha256 !== sha256(buf)) errors.push(`${f.name}: sha256 mismatch (run archive:sync)`);
  }
  return errors;
}

export function loadModels() {
  if (!existsSync(modelsDir)) return [];
  return readdirSync(modelsDir).filter((d) => statSync(join(modelsDir, d)).isDirectory()).sort()
    .map((slug) => {
      const dir = join(modelsDir, slug);
      const meta = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
      return { slug, dir, meta };
    });
}

function sync() {
  for (const { dir, meta } of loadModels()) {
    for (const f of meta.files) {
      const buf = readFileSync(join(dir, f.name));
      f.sizeBytes = buf.length; f.sha256 = sha256(buf);
    }
    writeFileSync(join(dir, "metadata.json"), JSON.stringify(meta, null, 2) + "\n");
    console.log(`synced ${meta.slug}`);
  }
}
function validate() {
  const models = loadModels();
  let bad = 0;
  const seen = new Set();
  for (const { slug, dir, meta } of models) {
    const errors = validateModel(meta, dir);
    if (meta.slug !== slug) errors.push(`folder "${slug}" != slug "${meta.slug}"`);
    if (seen.has(meta.slug)) errors.push(`duplicate slug ${meta.slug}`);
    seen.add(meta.slug);
    if (errors.length) { bad++; console.error(`✗ ${slug}\n  - ${errors.join("\n  - ")}`); }
    else console.log(`✓ ${slug}`);
  }
  if (bad) { console.error(`${bad} model(s) invalid`); process.exit(1); }
  console.log(`Archive OK: ${models.length} model(s)`);
  return models;
}
function index() {
  const models = validate().map(({ meta }) => meta)
    .sort((a, b) => a.title.localeCompare(b.title));
  const out = { generatedAt: new Date().toISOString(), count: models.length, models };
  writeFileSync(join(root, "archive", "index.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`Wrote archive/index.json (${models.length} models)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] ?? "validate";
  if (cmd === "validate") validate();
  else if (cmd === "sync") sync();
  else if (cmd === "index") index();
  else { console.error(`Unknown command ${cmd}`); process.exit(2); }
}
