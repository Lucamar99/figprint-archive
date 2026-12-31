import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { SITE_NAME, siteUrl } from "../lib/data";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: "A free, searchable archive of complete minifigures and printed parts (LDraw / BrickLink Studio), with moderated community uploads.",
  alternates: { canonical: "/" },
  openGraph: { title: SITE_NAME, type: "website", url: "/" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to main content</a>
        <header className="site">
          <div className="wrap">
            <Link className="brand" href="/">
              <span className="studs" aria-hidden="true">
                <i style={{ background: "#c4281c" }} /><i style={{ background: "#f7c500" }} /><i style={{ background: "#0057a8" }} />
              </span>
              FigPrint Archive
            </Link>
            <nav className="main" aria-label="Main">
              <Link href="/">Search</Link>
              <Link href="/upload">Upload</Link>
              <Link href="/moderation">Moderation</Link>
            </nav>
          </div>
        </header>
        <main id="main"><div className="wrap">{children}</div></main>
        <footer className="site">
          <div className="wrap">
            <p>Community archive of fan-made minifigure models. Not affiliated with the LEGO Group.
              Models belong to their authors under the licence shown on each page.
              Demo records are clearly labelled and built from official LDraw parts under CC BY 4.0.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
