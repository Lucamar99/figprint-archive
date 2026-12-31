import { describe, expect, it } from "vitest";
import { searchModels, facets } from "../lib/catalog";
import type { ArchiveModel } from "../lib/types";

const mk = (p: Partial<ArchiveModel>): ArchiveModel => ({
  slug: "x", title: "X", character: "Hero", partType: "torso", theme: "Space",
  setNumber: "1234-1", setName: "Moon Base", codes: { bricklink: "torso-1", rebrickable: "rb1", ldraw: "973p1" },
  author: "A", license: "CC-BY-4.0", description: "printed", verification: "unverified",
  demo: false, accent: "#000", components: [], files: [], createdAt: "2026-01-01", ...p,
});
const models = [
  mk({ slug: "a", title: "Space Hero Torso" }),
  mk({ slug: "b", title: "Castle Knight", character: "Knight", theme: "Castle", partType: "complete-minifigure",
       setNumber: "9999", setName: "Keep", codes: { bricklink: "cas001", rebrickable: null, ldraw: null } }),
];
describe("searchModels", () => {
  it("matches free text across fields, all terms", () => {
    expect(searchModels(models, { q: "space torso" }).map((m) => m.slug)).toEqual(["a"]);
    expect(searchModels(models, { q: "knight" }).map((m) => m.slug)).toEqual(["b"]);
  });
  it("filters by part type, theme, character, set and code", () => {
    expect(searchModels(models, { partType: "complete-minifigure" })).toHaveLength(1);
    expect(searchModels(models, { theme: "castle" })).toHaveLength(1);
    expect(searchModels(models, { character: "hero" })).toHaveLength(1);
    expect(searchModels(models, { set: "moon" })).toHaveLength(1);
    expect(searchModels(models, { set: "9999" })).toHaveLength(1);
    expect(searchModels(models, { code: "973" })).toHaveLength(1);
    expect(searchModels(models, { code: "cas" })).toHaveLength(1);
  });
  it("returns empty for no match and facets are unique/sorted", () => {
    expect(searchModels(models, { q: "zzzz" })).toEqual([]);
    expect(facets(models).themes).toEqual(["Castle", "Space"]);
  });
});
