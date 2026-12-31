import { describe, expect, it } from "vitest";
import { validateArchiveModel } from "../lib/archive-schema";
import { canTransition, transition, exportToArchive, slugify, type Submission } from "../lib/moderation";
import { validateModel } from "../scripts/archive.mjs";
import index from "../archive/index.json";

describe("archive validation", () => {
  it("demo archive index entries are valid", () => {
    expect(index.models.length).toBeGreaterThanOrEqual(4);
    for (const m of index.models) {
      expect(validateArchiveModel(m)).toEqual([]);
      expect(m.demo).toBe(true);
      expect(m.author).toBe("LDraw.org contributors");
      expect(m.license).toBe("CC-BY-4.0");
      expect(m.character).toBe("Emmet Brickowski");
    }
  });
  it("rejects bad slug/files and script validator catches missing files", () => {
    const bad = { ...index.models[0], slug: "Bad Slug", files: [] };
    expect(validateArchiveModel(bad).length).toBeGreaterThan(0);
    const errs = validateModel({ ...index.models[0], files: [{ name: "nope.ldr", format: "ldr", sizeBytes: 1, sha256: "0".repeat(64), role: "source" }] },
      "archive/models/demo-emmet");
    expect(errs.join()).toMatch(/missing/);
  });
});

const sub: Submission = {
  id: "1", status: "pending", title: "Space Hero Torso!", character: "Hero", partType: "torso",
  theme: "Space", setNumber: "1234-1", author: "contributor", license: "CC-BY-4.0",
  description: "d", codes: { bricklink: null, rebrickable: null, ldraw: null },
  files: [{ name: "torso.ldr", sizeBytes: 10, sha256: "a".repeat(64) },
          { name: "preview.glb", sizeBytes: 20, sha256: "b".repeat(64) }],
  submittedAt: "2026-12-31",
};
describe("moderation", () => {
  it("only pending can transition, once", () => {
    expect(canTransition("pending", "approved")).toBe(true);
    expect(canTransition("approved", "rejected")).toBe(false);
    const approved = transition(sub, "approved");
    expect(() => transition(approved, "rejected")).toThrow(/Cannot move/);
  });
  it("exports approved submission to archive metadata", () => {
    expect(() => exportToArchive(sub)).toThrow(/Only approved/);
    const { folder, metadata } = exportToArchive(transition(sub, "approved"), new Date("2027-01-01"));
    expect(folder).toBe("archive/models/space-hero-torso");
    expect(metadata.slug).toBe("space-hero-torso");
    expect(metadata.files[1].role).toBe("preview");
    expect(validateArchiveModel(metadata)).toEqual([]);
    expect(slugify("  Héllo  World ")).toBe("hello-world");
  });
});
