import type { ArchiveModel } from "./types";

export type SubmissionStatus = "pending" | "approved" | "rejected";
export interface Submission {
  id: string;
  status: SubmissionStatus;
  title: string; character: string; partType: ArchiveModel["partType"]; theme: string;
  setNumber: string | null; author: string; license: string; description: string;
  codes: ArchiveModel["codes"];
  files: { name: string; sizeBytes: number; sha256: string }[];
  submittedAt: string;
  moderatorNote?: string;
}

const TRANSITIONS: Record<SubmissionStatus, SubmissionStatus[]> = {
  pending: ["approved", "rejected"],
  approved: [],
  rejected: [],
};
export function canTransition(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
export function transition(s: Submission, to: SubmissionStatus, note = ""): Submission {
  if (!canTransition(s.status, to)) {
    throw new Error(`Cannot move a ${s.status} submission to ${to}.`);
  }
  return { ...s, status: to, moderatorNote: note || s.moderatorNote };
}

export function slugify(title: string): string {
  return title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "model";
}

/** Produce the portable archive folder contents for an approved submission. */
export function exportToArchive(s: Submission, now = new Date()): { folder: string; metadata: ArchiveModel } {
  if (s.status !== "approved") throw new Error("Only approved submissions can be exported to the archive.");
  const slug = slugify(s.title);
  const metadata: ArchiveModel = {
    slug, title: s.title, character: s.character, partType: s.partType, theme: s.theme,
    setNumber: s.setNumber, setName: null, codes: s.codes, author: s.author,
    license: s.license, description: s.description, verification: "unverified",
    demo: false, accent: "#0057a8", components: [],
    files: s.files.map((f) => ({
      name: f.name,
      format: (f.name.split(".").pop() ?? "ldr") as ArchiveModel["files"][number]["format"],
      sizeBytes: f.sizeBytes, sha256: f.sha256,
      role: f.name.toLowerCase().endsWith(".glb") ? "preview" : "source",
    })),
    createdAt: now.toISOString().slice(0, 10),
  };
  return { folder: `archive/models/${slug}`, metadata };
}
