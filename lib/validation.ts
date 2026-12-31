// Pure upload validation shared by client and server. The server is authoritative.
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_SUBMISSION = 6;
export const MAX_PENDING_PER_USER = 5;
export const MAX_PACKAGE_BYTES = 10 * 1024 * 1024; // whole submission (real packages: ~0.5-3 MB)
export const MAX_PENDING_BYTES_PER_USER = 50 * 1024 * 1024; // 5 pending x 10 MB package cap
export const ALLOWED_EXTENSIONS = [".ldr", ".mpd", ".dat", ".io", ".glb", ".png"] as const; // .png = print texture
// .zip is intentionally NOT accepted in v1: archive contents cannot be fully
// inspected safely yet, so contributors upload the model files directly.
export const ALLOWED_LICENSES = ["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"] as const;

const MIME_BY_EXT: Record<string, string[]> = {
  ".ldr": ["text/plain", "application/octet-stream", ""],
  ".mpd": ["text/plain", "application/octet-stream", ""],
  ".dat": ["text/plain", "application/octet-stream", ""],
  ".io": ["application/zip", "application/octet-stream", ""],
  ".glb": ["model/gltf-binary", "application/octet-stream", ""],
  ".png": ["image/png", "application/octet-stream", ""],
};
const EXECUTABLE_MAGICS: number[][] = [
  [0x4d, 0x5a], // MZ (PE/EXE/DLL)
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0xfe, 0xed, 0xfa, 0xce], [0xce, 0xfa, 0xed, 0xfe],
  [0xfe, 0xed, 0xfa, 0xcf], [0xcf, 0xfa, 0xed, 0xfe], // Mach-O
  [0x23, 0x21], // #! script
];

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const clean = base.normalize("NFKD").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "-")
    .replace(/^\.+/, "").slice(0, 120);
  return clean || "file";
}
export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i).toLowerCase();
}

export interface FileInput { name: string; type: string; size: number; bytes: Uint8Array; }
export interface ValidationResult { ok: boolean; errors: string[]; safeName: string; }

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

export function validateUploadFile(file: FileInput): ValidationResult {
  const errors: string[] = [];
  const safeName = sanitizeFileName(file.name);
  const ext = extensionOf(safeName);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    errors.push(ext === ".zip"
      ? "ZIP archives are not accepted in v1; upload the .ldr/.mpd/.io/.glb files directly."
      : `Extension "${ext || "(none)"}" is not allowed. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`);
    return { ok: false, errors, safeName };
  }
  if (file.size <= 0) errors.push("File is empty.");
  if (file.size > MAX_FILE_BYTES) errors.push(`File exceeds the 5 MB limit (${file.size} bytes).`);
  if (file.bytes.length !== file.size) errors.push("Declared size does not match the received bytes.");
  const mimes = MIME_BY_EXT[ext];
  if (!mimes.includes((file.type || "").toLowerCase())) {
    errors.push(`MIME type "${file.type}" does not match ${ext} files.`);
  }
  if (EXECUTABLE_MAGICS.some((m) => startsWith(file.bytes, m))) {
    errors.push("Executable or script content is not allowed.");
    return { ok: false, errors, safeName };
  }
  if (ext === ".glb") {
    // glTF binary: magic "glTF", version 2, length == file size.
    const magicOk = startsWith(file.bytes, [0x67, 0x6c, 0x54, 0x46]);
    if (!magicOk) errors.push("GLB file is missing the glTF magic bytes.");
    else if (file.bytes.length >= 12) {
      const view = new DataView(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
      if (view.getUint32(4, true) !== 2) errors.push("Only glTF version 2 GLB files are accepted.");
      if (view.getUint32(8, true) !== file.bytes.length) errors.push("GLB header length does not match the file size.");
    } else errors.push("GLB file is truncated.");
  }
  if (ext === ".png") {
    if (!startsWith(file.bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      errors.push("PNG texture is missing the PNG signature.");
  }
  if (ext === ".io") {
    // BrickLink Studio .io is a ZIP container.
    if (!startsWith(file.bytes, [0x50, 0x4b, 0x03, 0x04])) {
      errors.push(".io file is not a valid ZIP-based Studio file (missing PK signature).");
    }
  }
  if (ext === ".ldr" || ext === ".mpd" || ext === ".dat") {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(file.bytes);
    if (text.includes("\u0000")) errors.push("LDraw file contains binary data.");
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const valid = lines.filter((l) => /^[0-5](\s|$)/.test(l));
    if (lines.length === 0 || valid.length === 0) {
      errors.push("LDraw file has no valid LDraw lines (lines must start with a line type 0-5).");
    } else if (valid.length / lines.length < 0.8) {
      errors.push("Most lines are not valid LDraw lines; the file looks corrupted or is not LDraw text.");
    }
    if (/<\s*(script|html|svg)/i.test(text)) errors.push("Embedded script/HTML content is not allowed.");
  }
  return { ok: errors.length === 0, errors, safeName };
}

export interface SubmissionMeta {
  title: string; character: string; partType: string; theme: string;
  setNumber?: string; bricklink?: string; rebrickable?: string; ldraw?: string;
  license: string; description: string; rightsDeclaration: boolean;
}
export function validateSubmissionMeta(m: Partial<SubmissionMeta>): string[] {
  const errors: string[] = [];
  const req = (v: unknown, label: string, max = 200) => {
    if (typeof v !== "string" || !v.trim()) errors.push(`${label} is required.`);
    else if (v.length > max) errors.push(`${label} is too long (max ${max} characters).`);
  };
  req(m.title, "Title"); req(m.character, "Character"); req(m.theme, "Theme");
  req(m.description, "Description", 2000);
  if (!["complete-minifigure", "torso", "head", "legs", "other-printed-part"].includes(m.partType ?? ""))
    errors.push("Part type is invalid.");
  if (!(ALLOWED_LICENSES as readonly string[]).includes(m.license ?? ""))
    errors.push(`License must be one of: ${ALLOWED_LICENSES.join(", ")}.`);
  if (m.rightsDeclaration !== true)
    errors.push("You must declare that you created this model or have the right to share it.");
  for (const [v, label] of [[m.setNumber, "Set number"], [m.bricklink, "BrickLink code"],
    [m.rebrickable, "Rebrickable code"], [m.ldraw, "LDraw code"]] as const) {
    if (v && !/^[\w.\- ]{1,40}$/.test(v)) errors.push(`${label} contains invalid characters.`);
  }
  return errors;
}

export interface QuotaState { pendingCount: number; pendingBytes: number; }
export function checkQuota(state: QuotaState, incomingBytes: number, incomingFiles: number): string[] {
  const errors: string[] = [];
  if (incomingFiles < 1) errors.push("Attach at least one model file.");
  if (incomingFiles > MAX_FILES_PER_SUBMISSION)
    errors.push(`At most ${MAX_FILES_PER_SUBMISSION} files per submission.`);
  if (state.pendingCount >= MAX_PENDING_PER_USER)
    errors.push(`Quota reached: at most ${MAX_PENDING_PER_USER} pending submissions per account. Wait for moderation.`);
  if (incomingBytes > MAX_PACKAGE_BYTES)
    errors.push("Submission package exceeds the 10 MB total limit (typical complete packages are 0.5-3 MB).");
  if (state.pendingBytes + incomingBytes > MAX_PENDING_BYTES_PER_USER)
    errors.push("Quota reached: pending uploads would exceed 50 MB per account.");
  return errors;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
