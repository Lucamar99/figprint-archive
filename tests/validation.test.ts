import { describe, expect, it } from "vitest";
import { validateUploadFile, validateSubmissionMeta, checkQuota, sanitizeFileName, MAX_FILE_BYTES } from "../lib/validation";

const enc = (s: string) => new TextEncoder().encode(s);
const file = (name: string, bytes: Uint8Array, type = "") => ({ name, type, size: bytes.length, bytes });

describe("validateUploadFile", () => {
  it("accepts valid LDraw text", () => {
    const r = validateUploadFile(file("torso.ldr", enc("0 torso\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 973.dat\n"), "text/plain"));
    expect(r.ok).toBe(true);
  });
  it("rejects zip in v1 with explanation", () => {
    const r = validateUploadFile(file("a.zip", new Uint8Array([0x50, 0x4b, 3, 4]), "application/zip"));
    expect(r.ok).toBe(false); expect(r.errors.join()).toMatch(/not accepted in v1/);
  });
  it("rejects executables disguised as ldr and scripts", () => {
    expect(validateUploadFile(file("x.ldr", new Uint8Array([0x4d, 0x5a, 1, 2]))).ok).toBe(false);
    expect(validateUploadFile(file("x.ldr", enc("#!/bin/sh\necho hi"))).ok).toBe(false);
    expect(validateUploadFile(file("x.exe", enc("hi"))).ok).toBe(false);
  });
  it("checks GLB magic, version and length", () => {
    const glb = new Uint8Array(12); glb.set(enc("glTF"));
    new DataView(glb.buffer).setUint32(4, 2, true); new DataView(glb.buffer).setUint32(8, 12, true);
    expect(validateUploadFile(file("p.glb", glb, "model/gltf-binary")).ok).toBe(true);
    expect(validateUploadFile(file("p.glb", enc("not a glb at all"))).ok).toBe(false);
  });
  it("checks .io zip magic and MIME mismatch and size", () => {
    expect(validateUploadFile(file("m.io", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).ok).toBe(true);
    expect(validateUploadFile(file("m.io", enc("plain text"))).ok).toBe(false);
    expect(validateUploadFile(file("t.ldr", enc("0 x\n"), "image/png")).ok).toBe(false);
    const big = new Uint8Array(MAX_FILE_BYTES + 1); big[0] = 0x30;
    expect(validateUploadFile(file("t.ldr", big)).errors.join()).toMatch(/5 MB/);
  });
  it("accepts PNG textures by magic, rejects fake PNG", () => {
    const png = new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]);
    expect(validateUploadFile(file("print.png", png, "image/png")).ok).toBe(true);
    expect(validateUploadFile(file("print.png", enc("not png at all"), "image/png")).ok).toBe(false);
  });
  it("rejects non-LDraw text and sanitizes names", () => {
    expect(validateUploadFile(file("t.ldr", enc("hello world\nfoo bar\n"))).ok).toBe(false);
    expect(sanitizeFileName("../../etc/passwd.ldr")).toBe("passwd.ldr");
    expect(sanitizeFileName("my model (1).ldr")).toBe("my-model-_1_.ldr");
  });
});
describe("meta + quota", () => {
  const good = { title: "T", character: "C", partType: "torso", theme: "Space",
    license: "CC-BY-4.0", description: "d", rightsDeclaration: true };
  it("accepts complete meta, rejects missing rights/license", () => {
    expect(validateSubmissionMeta(good)).toEqual([]);
    expect(validateSubmissionMeta({ ...good, rightsDeclaration: false }).join()).toMatch(/declare/);
    expect(validateSubmissionMeta({ ...good, license: "All rights reserved" }).join()).toMatch(/License/);
  });
  it("enforces pending count and byte quotas", () => {
    expect(checkQuota({ pendingCount: 5, pendingBytes: 0 }, 10, 1).join()).toMatch(/pending submissions/);
    expect(checkQuota({ pendingCount: 0, pendingBytes: 50 * 1024 * 1024 }, 10, 1).join()).toMatch(/50 MB/);
    expect(checkQuota({ pendingCount: 0, pendingBytes: 0 }, 11 * 1024 * 1024, 2).join()).toMatch(/10 MB/);
    expect(checkQuota({ pendingCount: 0, pendingBytes: 0 }, 10, 0).join()).toMatch(/at least one/);
    expect(checkQuota({ pendingCount: 1, pendingBytes: 100 }, 100, 2)).toEqual([]);
  });
});
