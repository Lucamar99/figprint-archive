// Build the FigPrint Archive demo records from REAL official LDraw parts.
//
// The demo figure is Emmet Brickowski (The LEGO Movie, set 70803), assembled
// from official LDraw library parts — no invented geometry, no product photos:
//   head   3626cp8j.dat  (BrickLink 3626pb1089)  yellow
//   hair   15443.dat                             reddish brown
//   torso  76382p8i.dat  (BrickLink 973pb1561c01, arms+hands shortcut) orange
//   legs   73200bp8h.dat (BrickLink 970c00pb0282, hips+legs shortcut)  orange
// LDraw parts are CC BY 4.0 (some also CC BY 2.0); authors are credited in
// each record's metadata. Regenerate with:
//   LDRAW_LIBRARY=/path/to/ldraw node scripts/build-demo-figure.mjs
// then render card previews (scripts/render-card-previews.mjs), then
//   node scripts/archive.mjs sync && node scripts/archive.mjs index
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIB = process.env.LDRAW_LIBRARY
  || join(homedir(), "workspace/goals/editor-lego-tipo-bricklink-studio-in-rust/hidden_files/dati-test/ldraw");
if (!existsSync(join(LIB, "parts"))) {
  console.error(`LDraw library not found at ${LIB} — set LDRAW_LIBRARY to a library folder containing parts/, p/ and LDConfig.ldr`);
  process.exit(1);
}

// ---- LDraw colours from LDConfig.ldr ----
const colours = new Map();
for (const line of readFileSync(join(LIB, "LDConfig.ldr"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^0 !COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+#([0-9A-Fa-f]{6})/);
  if (m) colours.set(+m[2], { name: m[1], hex: m[3] });
}
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function colourRGB(code) {
  const c = colours.get(code);
  if (!c) return [0.8, 0.8, 0.8];
  return [0, 2, 4].map((i) => srgbToLinear(parseInt(c.hex.slice(i, i + 2), 16) / 255));
}

// ---- LDraw parser: resolve subfiles, collect triangles per colour ----
function findPart(name) {
  const clean = name.replace(/\\/g, "/");
  for (const dir of ["parts", "parts/s", "p", "p/48", ""]) {
    for (const cand of [join(LIB, dir, clean), join(LIB, dir, basename(clean))]) {
      if (existsSync(cand)) return cand;
    }
  }
  return null;
}
const cache = new Map();
function readPart(path) {
  if (!cache.has(path)) cache.set(path, readFileSync(path, "utf8").split(/\r?\n/));
  return cache.get(path);
}
// mat: 3x3 row-major, pos: [x,y,z]; colour: inherited colour code
function collect(path, mat, pos, colour, out, depth = 0) {
  if (depth > 16) return;
  for (const line of readPart(path)) {
    const t = line.trim().split(/\s+/);
    if (!t[0]) continue;
    if (t[0] === "1" && t.length >= 15) {
      const c = +t[1];
      const p = t.slice(2, 5).map(Number);
      const m = t.slice(5, 14).map(Number);
      const file = t.slice(14).join(" ");
      const nm = Array.from({ length: 9 }, (_, i) => {
        const r = (i / 3) | 0, col = i % 3;
        return mat[r * 3] * m[col] + mat[r * 3 + 1] * m[3 + col] + mat[r * 3 + 2] * m[6 + col];
      });
      const np = [0, 1, 2].map((r) => mat[r * 3] * p[0] + mat[r * 3 + 1] * p[1] + mat[r * 3 + 2] * p[2] + pos[r]);
      const sub = findPart(file);
      if (!sub) { console.warn("missing subfile", file); continue; }
      collect(sub, nm, np, c === 16 ? colour : c, out, depth + 1);
    } else if (t[0] === "3" || t[0] === "4") {
      const c = +t[1] === 16 ? colour : +t[1];
      if (+t[1] === 24) continue; // edge colour: not a surface
      const n = t[0] === "3" ? 3 : 4;
      const v = [];
      for (let i = 0; i < n; i++) {
        const p = t.slice(2 + i * 3, 5 + i * 3).map(Number);
        v.push([0, 1, 2].map((r) => mat[r * 3] * p[0] + mat[r * 3 + 1] * p[1] + mat[r * 3 + 2] * p[2] + pos[r]));
      }
      if (!out.has(c)) out.set(c, []);
      const arr = out.get(c);
      arr.push(v[0], v[1], v[2]);
      if (n === 4) arr.push(v[0], v[2], v[3]);
    }
  }
}
// placements: [{file, colour, pos:[x,y,z]}] in LDraw coords (y down, front -z)
function geometry(placements) {
  const out = new Map();
  for (const pl of placements) {
    const path = findPart(pl.file);
    if (!path) throw new Error(`part not in library: ${pl.file}`);
    collect(path, [1, 0, 0, 0, 1, 0, 0, 0, 1], pl.pos, pl.colour, out);
  }
  return out;
}

// ---- GLB writer: one mesh, one primitive per colour, flat normals ----
// LDraw (x, y-down, front -z) -> glTF (x, up, front +z), scaled to metres-ish.
const SCALE = 0.04;
function writeGlb(geo, outPath) {
  const chunks = []; // {positions, normals, colour}
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const [code, tris] of [...geo.entries()].sort((a, b) => a[0] - b[0])) {
    const pos = [], nor = [];
    for (let i = 0; i < tris.length; i += 3) {
      const p = tris.slice(i, i + 3).map(([x, y, z]) => [x * SCALE, -y * SCALE, -z * SCALE]);
      const [a, b, c] = p;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const len = Math.hypot(...n) || 1;
      n = n.map((x) => x / len);
      // LDraw front faces wind CCW seen from outside; the y/z flip mirrors
      // handedness, so reverse each triangle to keep outward faces.
      for (const q of [p[0], p[2], p[1]]) {
        pos.push(...q); nor.push(-n[0], -n[1], -n[2]);
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); }
      }
    }
    chunks.push({ pos, nor, colour: colourRGB(code) });
  }
  const binParts = [], bufferViews = [], accessors = [], materials = [], primitives = [];
  let offset = 0;
  const push = (arr) => {
    const buf = Buffer.from(new Float32Array(arr).buffer);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    binParts.push(buf); offset += buf.length;
    return bufferViews.length - 1;
  };
  for (const ch of chunks) {
    const pView = push(ch.pos), nView = push(ch.nor);
    const count = ch.pos.length / 3;
    accessors.push({ bufferView: pView, componentType: 5126, count, type: "VEC3", min, max });
    accessors.push({ bufferView: nView, componentType: 5126, count, type: "VEC3" });
    materials.push({
      pbrMetallicRoughness: { baseColorFactor: [...ch.colour, 1], metallicFactor: 0, roughnessFactor: 0.32 },
      doubleSided: true,
    });
    primitives.push({ attributes: { POSITION: accessors.length - 2, NORMAL: accessors.length - 1 }, material: materials.length - 1 });
  }
  const bin = Buffer.concat(binParts);
  const gltf = {
    asset: { version: "2.0", generator: "FigPrint Archive LDraw-to-GLB (official LDraw parts, CC BY 4.0)" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "Emmet (LDraw parts)" }],
    meshes: [{ primitives }], materials, accessors, bufferViews,
    buffers: [{ byteLength: bin.length }],
  };
  const json = Buffer.from(JSON.stringify(gltf));
  const pad = (b, byte) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, byte)]);
  const jsonP = pad(json, 0x20), binP = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonP.length + 8 + binP.length, 8);
  const chunkHead = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  writeFileSync(outPath, Buffer.concat([head, chunkHead(jsonP.length, 0x4e4f534a), jsonP, chunkHead(binP.length, 0x004e4942), binP]));
  return chunks.reduce((s, c) => s + c.pos.length / 9, 0);
}

// ---- Emmet assembly (LDraw coordinates, y down, front -z) ----
// Legs shortcut origin: hips top y=0, feet y=40. Torso origin: shoulders y=0,
// waist y=32 -> placed at y=-32. Head origin: stud top y=-4, bottom y=24 ->
// placed at y=-56 so its bottom rests on the shoulders. Hair shares head origin.
const PARTS = {
  legs: { file: "73200bp8h.dat", colour: 25, pos: [0, 0, 0] },
  torso: { file: "76382p8i.dat", colour: 25, pos: [0, -32, 0] },
  head: { file: "3626cp8j.dat", colour: 14, pos: [0, -56, 0] },
  hair: { file: "15443.dat", colour: 70, pos: [0, -56, 0] },
};
const CREDIT = "LDraw.org contributors";
const LICENSE = "CC-BY-4.0";
const base = {
  character: "Emmet Brickowski", theme: "The LEGO Movie", year: 2014,
  setNumber: "70803", setName: "Cloud Cuckoo Palace",
  author: CREDIT, license: LICENSE, verification: "demo", demo: true,
  accent: "#d67923", createdAt: "2026-12-31",
};
const RECORDS = [
  {
    slug: "demo-emmet", partType: "complete-minifigure",
    title: "Emmet Brickowski — complete minifigure (demo record)",
    codes: { bricklink: null, rebrickable: null, ldraw: null },
    description: "Demo record assembled by FigPrint Archive from official LDraw library parts — not a user upload. Emmet Brickowski from The LEGO Movie (set 70803 Cloud Cuckoo Palace): printed head 3626cp8j (BrickLink 3626pb1089), hair 15443, printed torso with arms and hands 76382p8i (BrickLink 973pb1561c01), printed hips and legs 73200bp8h (BrickLink 970c00pb0282). Part geometry by LDraw.org contributors Earnest J. Banbury, Chris Böhnke, John Troxler, Magnus Forsberg, Willy Tschager and Chris Dee, licensed CC BY 4.0 via LDraw.org. LEGO® is a trademark of the LEGO Group, which does not sponsor or endorse this archive.",
    placements: [PARTS.legs, PARTS.torso, PARTS.head, PARTS.hair],
    ldr: [
      "0 Emmet Brickowski - complete minifigure (FigPrint Archive demo record)",
      "0 Assembled from official LDraw parts, CC BY 4.0, see metadata.json for credits",
      "1 25 0 0 0 1 0 0 0 1 0 0 0 1 73200bp8h.dat",
      "1 25 0 -32 0 1 0 0 0 1 0 0 0 1 76382p8i.dat",
      "1 14 0 -56 0 1 0 0 0 1 0 0 0 1 3626cp8j.dat",
      "1 70 0 -56 0 1 0 0 0 1 0 0 0 1 15443.dat",
    ],
    components: [
      { name: "Emmet printed head (3626cp8j)", partType: "head", codes: { ldraw: "3626cp8j", bricklink: "3626pb1089", rebrickable: "3626cpr1354" }, ref: "component:demo-emmet-head" },
      { name: "Emmet printed torso with arms and hands (76382p8i)", partType: "torso", codes: { ldraw: "76382p8i", bricklink: "973pb1561c01", rebrickable: "973c28h01pr2538" }, ref: "component:demo-emmet-torso" },
      { name: "Emmet printed hips and legs (73200bp8h)", partType: "legs", codes: { ldraw: "73200bp8h", bricklink: "970c00pb0282", rebrickable: "970c34pr0605" }, ref: "component:demo-emmet-legs" },
      { name: "Emmet hair (15443)", partType: "other-printed-part", codes: { ldraw: "15443", bricklink: "15443" } },
    ],
  },
  {
    slug: "demo-emmet-head", partType: "head",
    title: "Emmet printed head 3626cp8j (demo record)",
    codes: { bricklink: "3626pb1089", rebrickable: "3626cpr1354", ldraw: "3626cp8j" },
    description: "Demo record: Emmet's printed head, official LDraw part 3626cp8j (BrickLink 3626pb1089, Rebrickable 3626cpr1354), open smile with teeth on the front and a scared face on the back. Geometry by John Troxler [Gargan] via LDraw.org, CC BY 4.0. Not a user upload.",
    placements: [{ ...PARTS.head, pos: [0, 0, 0] }],
    ldr: ["0 Emmet printed head (FigPrint Archive demo record)", "1 14 0 0 0 1 0 0 0 1 0 0 0 1 3626cp8j.dat"],
    components: [{ name: "Emmet printed head (3626cp8j)", partType: "head", codes: { ldraw: "3626cp8j", bricklink: "3626pb1089" } }],
  },
  {
    slug: "demo-emmet-torso", partType: "torso",
    title: "Emmet printed torso 76382p8i (demo record)",
    codes: { bricklink: "973pb1561c01", rebrickable: "973c28h01pr2538", ldraw: "76382p8i" },
    description: "Demo record: Emmet's printed torso with blue arms and yellow hands, official LDraw shortcut 76382p8i (BrickLink 973pb1561c01, Rebrickable 973c28h01pr2538), construction safety vest with reflective stripes over a blue shirt. Torso print by Earnest J. Banbury [Banbury], assembly by Chris Böhnke [KnightOfTarenta], via LDraw.org, CC BY 4.0. Not a user upload.",
    placements: [{ ...PARTS.torso, pos: [0, 0, 0] }],
    ldr: ["0 Emmet printed torso with arms and hands (FigPrint Archive demo record)", "1 25 0 0 0 1 0 0 0 1 0 0 0 1 76382p8i.dat"],
    components: [{ name: "Emmet printed torso with arms and hands (76382p8i)", partType: "torso", codes: { ldraw: "76382p8i", bricklink: "973pb1561c01" } }],
  },
  {
    slug: "demo-emmet-legs", partType: "legs",
    title: "Emmet printed hips and legs 73200bp8h (demo record)",
    codes: { bricklink: "970c00pb0282", rebrickable: "970c34pr0605", ldraw: "73200bp8h" },
    description: "Demo record: Emmet's printed hips and legs, official LDraw shortcut 73200bp8h (BrickLink 970c00pb0282, Rebrickable 970c34pr0605), belt, reflective stripes and 'EMMET' badge. Geometry by Willy Tschager [Holly-Wood] and Chris Dee [cwdee] via LDraw.org, CC BY 4.0. Not a user upload.",
    placements: [PARTS.legs],
    ldr: ["0 Emmet printed hips and legs (FigPrint Archive demo record)", "1 25 0 0 0 1 0 0 0 1 0 0 0 1 73200bp8h.dat"],
    components: [{ name: "Emmet printed hips and legs (73200bp8h)", partType: "legs", codes: { ldraw: "73200bp8h", bricklink: "970c00pb0282" } }],
  },
];

const modelsDir = join(root, "archive", "models");
for (const old of ["demo-complete-minifigure", "demo-printed-head", "demo-printed-torso", "demo-printed-legs"]) {
  rmSync(join(modelsDir, old), { recursive: true, force: true });
}
for (const rec of RECORDS) {
  const dir = join(modelsDir, rec.slug);
  mkdirSync(dir, { recursive: true });
  const ldrName = `${rec.slug}.ldr`;
  writeFileSync(join(dir, ldrName), rec.ldr.join("\n") + "\n");
  const tris = writeGlb(geometry(rec.placements), join(dir, "preview.glb"));
  const meta = {
    ...base, slug: rec.slug, title: rec.title, partType: rec.partType,
    codes: rec.codes, description: rec.description, components: rec.components,
    files: [
      { name: ldrName, format: "ldr", sizeBytes: 0, sha256: "", role: "source" },
      { name: "preview.glb", format: "glb", sizeBytes: 0, sha256: "", role: "preview-derivative", derivedFrom: ldrName, regenerable: true },
      { name: "preview.png", format: "png", sizeBytes: 0, sha256: "", role: "preview-derivative", derivedFrom: "preview.glb", regenerable: true },
    ],
  };
  writeFileSync(join(dir, "metadata.json"), JSON.stringify(meta, null, 2) + "\n");
  console.log(`${rec.slug}: ${tris} triangles`);
}
console.log("Now: node scripts/render-card-previews.mjs && node scripts/archive.mjs sync && node scripts/archive.mjs index");
