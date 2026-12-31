import type { ArchiveModel } from "./types";

const PART_TYPES = ["complete-minifigure", "torso", "head", "legs", "other-printed-part"];
const FORMATS = ["ldr", "mpd", "dat", "io", "glb", "png", "webp"];

/** Validate one archive metadata.json object. Returns human-readable errors. */
export function validateArchiveModel(raw: unknown): string[] {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") return ["metadata is not an object"];
  const m = raw as Partial<ArchiveModel>;
  const reqStr = (k: keyof ArchiveModel) => {
    if (typeof m[k] !== "string" || !(m[k] as string).trim()) errors.push(`${k} is required`);
  };
  (["slug", "title", "character", "theme", "author", "license", "description", "createdAt"] as const).forEach(reqStr);
  if (m.slug && !/^[a-z0-9][a-z0-9-]*$/.test(m.slug)) errors.push("slug must be lowercase kebab-case");
  if (!PART_TYPES.includes(m.partType ?? "")) errors.push(`partType must be one of ${PART_TYPES.join(", ")}`);
  if (!["demo", "unverified", "community-checked", "verified"].includes(m.verification ?? ""))
    errors.push("verification status is invalid");
  if (typeof m.demo !== "boolean") errors.push("demo must be a boolean");
  if (m.demo && m.verification !== "demo") errors.push("demo models must have verification \"demo\"");
  if (!m.codes || typeof m.codes !== "object") errors.push("codes object is required");
  if (!Array.isArray(m.components)) errors.push("components must be an array");
  if (!Array.isArray(m.files) || m.files.length === 0) errors.push("at least one file is required");
  else for (const f of m.files) {
    if (!f.name || /[\\/]/.test(f.name)) errors.push(`file name "${f.name}" must not contain a path`);
    if (!FORMATS.includes(f.format)) errors.push(`file "${f.name}" has invalid format "${f.format}"`);
    if (!Number.isInteger(f.sizeBytes) || f.sizeBytes <= 0) errors.push(`file "${f.name}" has invalid sizeBytes`);
    if (!/^[a-f0-9]{64}$/.test(f.sha256 ?? "")) errors.push(`file "${f.name}" has invalid sha256`);
  }
  for (const c of m.components ?? []) {
    if (c.ref && !/^[a-z0-9][a-z0-9:_-]*$/.test(c.ref)) errors.push(`component "${c.name}" has invalid shared ref`);
    if (c.sha256 && !/^[a-f0-9]{64}$/.test(c.sha256)) errors.push(`component "${c.name}" has invalid sha256`);
  }
  for (const f of m.files ?? []) {
    if ((f.role === "texture-derivative" || f.role === "preview-derivative") && !f.derivedFrom)
      errors.push(`derivative "${f.name}" must declare derivedFrom`);
  }
  return errors;
}
