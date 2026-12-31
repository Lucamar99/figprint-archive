import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import { models, getModel, siteUrl } from "../../../lib/data";
import { PART_TYPE_LABELS } from "../../../lib/catalog";
import ModelArt from "../../../components/ModelArt";

const GlbViewer = dynamic(() => import("../../../components/GlbViewer"), {
  loading: () => <div className="panel">Loading 3D preview…</div>,
});

export function generateStaticParams() { return models.map((m) => ({ slug: m.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const m = getModel((await params).slug);
  if (!m) return {};
  return {
    title: m.title, description: m.description,
    alternates: { canonical: `/models/${m.slug}` },
    openGraph: { title: m.title, description: m.description, type: "article", url: `/models/${m.slug}` },
  };
}

const fmtBytes = (n: number) => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`;

export default async function ModelPage({ params }: { params: Promise<{ slug: string }> }) {
  const m = getModel((await params).slug);
  if (!m) notFound();
  const glb = m.files.find((f) => f.format === "glb");
  const jsonLd = {
    "@context": "https://schema.org", "@type": "3DModel",
    name: m.title, description: m.description,
    url: `${siteUrl()}/models/${m.slug}`,
    author: { "@type": "Person", name: m.author },
    license: m.license, isAccessibleForFree: true,
    encoding: m.files.map((f) => ({
      "@type": "MediaObject", name: f.name, contentSize: `${f.sizeBytes}`,
      contentUrl: `${siteUrl()}/api/models/${m.slug}/files/${encodeURIComponent(f.name)}?download=1`,
    })),
  };
  return (
    <>
      <p><Link href="/">← Back to search</Link></p>
      <div>{m.demo && <span className="badge">Demo record</span>}{" "}
        <span className="badge blue">{PART_TYPE_LABELS[m.partType]}</span>{" "}
        <span className={`badge ${m.verification === "verified" ? "green" : ""}`}>{m.verification}</span></div>
      <h1>{m.title}</h1>
      <p className="lede">{m.description}</p>
      {m.demo && <div className="notice"><strong>Demo record:</strong> assembled by FigPrint Archive
        from official LDraw library parts (CC BY 4.0, authors credited below) to show how a real
        record looks. It is not a user upload.</div>}

      <div className="detail">
        <section aria-label="Preview">
          {glb ? (
            <>
              <GlbViewer src={`/api/models/${m.slug}/files/${encodeURIComponent(glb.name)}`} label={m.title} />
              <p className="meta">3D preview ({glb.name}, generated derivative — the source files are the
                authoritative model). Drag to rotate and check the print on the back too.</p>
            </>
          ) : (
            <>
              <div className="viewer"><ModelArt slug={m.slug} title={m.title} hasPreview={m.files.some((f) => f.name === "preview.png")} /></div>
              <p className="meta">No 3D (GLB) preview for this model yet; a render of the model is shown
                instead. The downloadable source files below are complete.</p>
            </>
          )}
        </section>

        <section className="panel" aria-label="Details and downloads">
          <h2 style={{ marginTop: 0 }}>Details</h2>
          <table>
            <tbody>
              <tr><th scope="row">Character</th><td>{m.character}</td></tr>
              <tr><th scope="row">Theme</th><td>{m.theme}{m.year ? ` (${m.year})` : ""}</td></tr>
              <tr><th scope="row">Set</th><td>{m.setNumber ? <span className="mono">{m.setNumber}</span> : "—"}{m.setName ? ` ${m.setName}` : ""}</td></tr>
              <tr><th scope="row">BrickLink</th><td className="mono">{m.codes.bricklink ?? "—"}</td></tr>
              <tr><th scope="row">Rebrickable</th><td className="mono">{m.codes.rebrickable ?? "—"}</td></tr>
              <tr><th scope="row">LDraw</th><td className="mono">{m.codes.ldraw ?? "—"}</td></tr>
              <tr><th scope="row">Author</th><td>{m.author}</td></tr>
              <tr><th scope="row">Licence</th><td>{m.license}</td></tr>
              <tr><th scope="row">Verification</th><td>{m.verification}</td></tr>
              <tr><th scope="row">Added</th><td>{m.createdAt}</td></tr>
            </tbody>
          </table>

          {m.components.length > 0 && <>
            <h2>Components</h2>
            <ul>
              {m.components.map((c, i) => (
                <li key={i}>{c.name} <span className="meta">({PART_TYPE_LABELS[c.partType] ?? c.partType})</span>
                  {c.ref && <> · <span className="mono meta" title="Shared component, stored once in the archive">{c.ref}</span></>}
                </li>
              ))}
            </ul>
          </>}

          <h2>Download</h2>
          <table>
            <thead><tr><th>File</th><th>Size</th><th><span className="mono">SHA-256</span></th><th></th></tr></thead>
            <tbody>
              {m.files.map((f) => (
                <tr key={f.name}>
                  <td className="mono">{f.name}<br /><span className="meta">{f.role}{f.regenerable ? " · regenerable" : ""}</span></td>
                  <td>{fmtBytes(f.sizeBytes)}</td>
                  <td className="mono" title={f.sha256}>{f.sha256.slice(0, 10)}…</td>
                  <td><a className="btn" href={`/api/models/${m.slug}/files/${encodeURIComponent(f.name)}?download=1`}
                    download={f.name}>Download</a></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="meta">Free to download without an account. Respect the licence above and credit the author.</p>
        </section>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}
