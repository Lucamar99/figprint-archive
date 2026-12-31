export type PartType = "complete-minifigure" | "torso" | "head" | "legs" | "other-printed-part";
export type VerificationStatus = "demo" | "unverified" | "community-checked" | "verified";

export interface ModelFile {
  name: string;
  format: "ldr" | "mpd" | "dat" | "io" | "glb" | "png" | "webp";
  sizeBytes: number;
  sha256: string;
  /**
   * source = contributor's original model file.
   * texture-original = approved original print texture, kept as submitted.
   * texture-derivative / preview-derivative = generated, compressed/resized
   *   (e.g. max 512/1024px WebP) or GLB preview; regenerable from the source,
   *   so it is never the only copy and can be dropped/rebuilt to save space.
   */
  role: "source" | "preview" | "texture-original" | "texture-derivative" | "preview-derivative";
  derivedFrom?: string;
  regenerable?: boolean;
}
export interface ModelComponent {
  name: string;
  partType: string;
  codes: Record<string, string>;
  /**
   * Shared-component reference (deduplication): the same printed head/torso/
   * legs reused by many minifigures is stored once in the archive and
   * referenced here by stable id + content hash, not copied into every
   * minifigure folder.
   */
  ref?: string;
  sha256?: string;
}
export interface ArchiveModel {
  slug: string;
  title: string;
  character: string;
  partType: PartType;
  theme: string;
  /** Release year when known; enables archive sharding by theme/year. */
  year?: number | null;
  setNumber: string | null;
  setName: string | null;
  codes: { bricklink: string | null; rebrickable: string | null; ldraw: string | null };
  author: string;
  license: string;
  description: string;
  verification: VerificationStatus;
  demo: boolean;
  accent: string;
  components: ModelComponent[];
  files: ModelFile[];
  createdAt: string;
}
export interface SearchFilters {
  q?: string; character?: string; set?: string; code?: string;
  partType?: string; theme?: string;
}
