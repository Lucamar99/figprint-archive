import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getModel } from "../../../../../../lib/data";

const TYPES: Record<string, string> = {
  ldr: "text/plain; charset=utf-8", mpd: "text/plain; charset=utf-8",
  dat: "text/plain; charset=utf-8", io: "application/zip",
  glb: "model/gltf-binary", png: "image/png", webp: "image/webp",
};

/** Serves only files listed in the model's archive metadata (no path traversal). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params;
  const model = getModel(slug);
  const entry = model?.files.find((f) => f.name === file);
  if (!model || !entry) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(join(process.cwd(), "archive", "models", model.slug, entry.name));
    const download = new URL(req.url).searchParams.get("download") === "1";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": TYPES[entry.format] ?? "application/octet-stream",
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        ...(download ? { "Content-Disposition": `attachment; filename="${entry.name}"` } : {}),
      },
    });
  } catch {
    return new Response("File unavailable", { status: 500 });
  }
}
