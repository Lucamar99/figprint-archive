import index from "../archive/index.json";
import type { ArchiveModel } from "./types";

export const models = index.models as unknown as ArchiveModel[];
export const getModel = (slug: string) => models.find((m) => m.slug === slug);
export const SITE_NAME = "FigPrint Archive";
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
