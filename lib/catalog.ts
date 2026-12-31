import type { ArchiveModel, SearchFilters } from "./types";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

export function searchModels(models: ArchiveModel[], f: SearchFilters): ArchiveModel[] {
  const q = norm(f.q ?? "");
  const code = norm(f.code ?? "");
  return models.filter((m) => {
    if (f.partType && m.partType !== f.partType) return false;
    if (f.theme && norm(m.theme) !== norm(f.theme)) return false;
    if (f.character && !norm(m.character).includes(norm(f.character))) return false;
    if (f.set) {
      const setHay = norm(`${m.setNumber ?? ""} ${m.setName ?? ""}`);
      if (!setHay.includes(norm(f.set))) return false;
    }
    if (code) {
      const codes = [m.codes.bricklink, m.codes.rebrickable, m.codes.ldraw,
        ...m.components.flatMap((c) => Object.values(c.codes))].filter(Boolean).map((c) => norm(c as string));
      if (!codes.some((c) => c.includes(code))) return false;
    }
    if (q) {
      const hay = norm([m.title, m.character, m.theme, m.setNumber ?? "", m.setName ?? "",
        m.codes.bricklink ?? "", m.codes.rebrickable ?? "", m.codes.ldraw ?? "", m.partType,
        m.description, ...m.components.map((c) => c.name)].join(" "));
      if (!q.split(/\s+/).every((term) => hay.includes(term))) return false;
    }
    return true;
  }).sort((a, b) => a.title.localeCompare(b.title));
}

export function facets(models: ArchiveModel[]) {
  const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b));
  return {
    themes: uniq(models.map((m) => m.theme)),
    characters: uniq(models.map((m) => m.character)),
    partTypes: uniq(models.map((m) => m.partType)),
  };
}
export const PART_TYPE_LABELS: Record<string, string> = {
  "complete-minifigure": "Complete minifigure",
  torso: "Printed torso",
  head: "Printed head",
  legs: "Printed legs",
  "other-printed-part": "Other printed part",
};
