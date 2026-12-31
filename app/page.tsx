import Link from "next/link";
import { models } from "../lib/data";
import { searchModels, facets, PART_TYPE_LABELS } from "../lib/catalog";
import ModelArt from "../components/ModelArt";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = { q: sp.q ?? "", character: sp.character ?? "", set: sp.set ?? "",
    code: sp.code ?? "", partType: sp.type ?? "", theme: sp.theme ?? "" };
  const results = searchModels(models, f);
  const fc = facets(models);
  const hasFilters = Object.values(f).some(Boolean);

  return (
    <>
      <p><span className="badge blue">Free · no account to search or download</span></p>
      <h1>Find the minifigure.<br />Download the model.</h1>
      <p className="lede">Complete minifigures and printed parts in LDraw / BrickLink Studio formats,
        contributed by the community and kept in a portable open archive.
        {models.some((m) => m.demo) && <> The catalogue currently contains <strong>labelled demo records only</strong> while the archive is being set up.</>}</p>

      <section className="searchbox" aria-label="Search the archive">
        <form method="get" action="/" role="search">
          <div className="search-row">
            <label className="sr-only" htmlFor="q" style={{ position: "absolute", left: "-9999px" }}>Search</label>
            <input id="q" type="search" name="q" defaultValue={f.q}
              placeholder="Search character, theme, set, code…" autoComplete="off" />
            <button type="submit">Search</button>
            {hasFilters && <Link className="btn secondary" href="/">Clear</Link>}
          </div>
          <div className="filters">
            <div>
              <label htmlFor="type">Part type</label>
              <select id="type" name="type" defaultValue={f.partType}>
                <option value="">All types</option>
                {fc.partTypes.map((t) => <option key={t} value={t}>{PART_TYPE_LABELS[t] ?? t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="theme">Theme</label>
              <select id="theme" name="theme" defaultValue={f.theme}>
                <option value="">All themes</option>
                {fc.themes.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="character">Character</label>
              <input id="character" name="character" defaultValue={f.character} placeholder="e.g. Knight" />
            </div>
            <div>
              <label htmlFor="set">Set number / name</label>
              <input id="set" name="set" defaultValue={f.set} placeholder="e.g. 75192" />
            </div>
            <div>
              <label htmlFor="code">BrickLink / Rebrickable / LDraw code</label>
              <input id="code" name="code" defaultValue={f.code} placeholder="e.g. 973pb…" />
            </div>
          </div>
        </form>
      </section>

      <h2 aria-live="polite">{results.length} {results.length === 1 ? "model" : "models"}{hasFilters ? " match your search" : " in the archive"}</h2>

      {results.length === 0 ? (
        <div className="empty">
          <h3>No models found</h3>
          <p>Try a shorter search, remove a filter, or check the part code.
            If you have modelled this minifigure yourself, you can contribute it.</p>
          <p><Link className="btn secondary" href="/">Show everything</Link>{" "}
             <Link className="btn" href="/upload">Upload a model</Link></p>
        </div>
      ) : (
        <div className="grid">
          {results.map((m) => (
            <article className="card" key={m.slug}>
              <div className="art"><ModelArt slug={m.slug} title={m.title} hasPreview={m.files.some((f) => f.name === "preview.png")} /></div>
              <div className="body">
                <div>
                  {m.demo && <span className="badge">Demo</span>}{" "}
                  <span className="badge blue">{PART_TYPE_LABELS[m.partType]}</span>
                </div>
                <h3><Link href={`/models/${m.slug}`}>{m.title}</Link></h3>
                <p className="meta">{m.character} · {m.theme}
                  {m.setNumber && <> · Set <span className="mono">{m.setNumber}</span></>}
                  <br />by {m.author} · {m.license}</p>
                <div className="codes mono" aria-label="Part codes">
                  {m.codes.bricklink && <span>BL {m.codes.bricklink}</span>}
                  {m.codes.rebrickable && <span>RB {m.codes.rebrickable}</span>}
                  {m.codes.ldraw && <span>LD {m.codes.ldraw}</span>}
                  <span>{m.files.map((x) => x.format.toUpperCase()).join(" · ")}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
