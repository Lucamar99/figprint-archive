// Card artwork: a render of the model's own GLB preview (preview.png in the
// archive folder), generated from the real geometry — never an illustration
// or product photo. Falls back to a plain panel when no render exists yet.
export default function ModelArt({ slug, title, hasPreview }: { slug: string; title: string; hasPreview: boolean }) {
  if (!hasPreview) {
    return (
      <div role="img" aria-label={`No preview render yet for ${title}`}
        style={{ aspectRatio: "640 / 440", display: "grid", placeItems: "center",
          background: "linear-gradient(160deg,#ffffff,#e8eff9 58%,#cfdcee)", color: "#5b6b82" }}>
        No preview yet
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/models/${slug}/files/preview.png`} alt={`3D render of ${title}`}
      width={640} height={440} loading="lazy"
      style={{ display: "block", width: "100%", height: "auto" }} />
  );
}
