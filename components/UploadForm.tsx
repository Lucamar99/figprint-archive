"use client";
import { useEffect, useState } from "react";
import { browserSupabase } from "../lib/supabase";
import { validateUploadFile, ALLOWED_LICENSES } from "../lib/validation";
import { PART_TYPE_LABELS } from "../lib/catalog";

export default function UploadForm({ configured }: { configured: boolean }) {
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = browserSupabase();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setSignedIn(data.user?.email ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) =>
      setSignedIn(session?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    const supabase = browserSupabase();
    if (!supabase) return;
    setBusy(true); setMessage(null);
    const { error } = await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: `${window.location.origin}/upload` },
    });
    setBusy(false);
    setMessage(error
      ? { kind: "error", text: "Could not send the sign-in link. Check the address and retry." }
      : { kind: "ok", text: "Sign-in link sent. Open it from your email, then come back here to upload." });
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    form.set("rightsDeclaration", form.get("rightsDeclaration") ? "true" : "false");
    // Client-side pre-check for fast feedback; the server re-validates everything.
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const r = validateUploadFile({ name: f.name, type: f.type, size: f.size, bytes });
      if (!r.ok) { setMessage({ kind: "error", text: `${f.name}: ${r.errors.join(" ")}` }); return; }
    }
    const supabase = browserSupabase();
    const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
    if (!data.session) { setMessage({ kind: "error", text: "Sign in first (magic link above)." }); return; }
    setBusy(true); setMessage(null);
    const res = await fetch("/api/upload", {
      method: "POST", body: form,
      headers: { Authorization: `Bearer ${data.session.access_token}` },
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      formEl.reset();
      setMessage({ kind: "ok", text: "Submitted. Your model is in the moderation queue; it appears in the archive only after approval." });
    } else {
      setMessage({ kind: "error", text: (body.errors ?? ["Upload failed."]).join(" ") });
    }
  }

  const disabled = !configured;
  return (
    <div>
      {!configured && (
        <div className="notice" role="status">
          <strong>Uploads are not configured yet.</strong> This local build has no Supabase project
          connected, so accounts and submissions are disabled. Searching and downloading work.
          The form below shows exactly what contributors will fill in.
        </div>
      )}
      {configured && !signedIn && (
        <form onSubmit={sendMagicLink} className="panel" style={{ marginBottom: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>Sign in to upload</h2>
          <p className="meta">Free account, email magic link (no password). An account is only
            needed to upload — searching and downloading stay open to everyone.</p>
          <label htmlFor="email">Email</label>
          <div className="search-row">
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              autoComplete="email" style={{ flex: "1 1 260px" }} />
            <button type="submit" disabled={busy}>Email me a sign-in link</button>
          </div>
        </form>
      )}
      {configured && signedIn && <p className="notice ok">Signed in as <strong>{signedIn}</strong>.</p>}
      {message && <div className={`notice ${message.kind === "error" ? "error" : "ok"}`} role="alert">{message.text}</div>}

      <form onSubmit={submit} className="form-grid" aria-describedby="upload-rules">
        <p id="upload-rules" className="meta">
          Accepted files: <span className="mono">.ldr .mpd .dat</span> (LDraw), <span className="mono">.io</span> (BrickLink Studio),
          <span className="mono"> .glb</span> preview, <span className="mono">.png</span> print texture.
          Max 5 MB per file, 10 MB per submission (typical packages are 0.5–3 MB), 5 pending submissions per account.
          ZIP archives are not accepted in v1 — upload the model files directly.
          Every submission is moderated before it enters the archive.
        </p>
        <div className="field"><label htmlFor="title">Title *</label>
          <input id="title" name="title" required disabled={disabled} placeholder="e.g. Space Hero — complete minifigure" /></div>
        <div className="field"><label htmlFor="character">Character *</label>
          <input id="character" name="character" required disabled={disabled} /></div>
        <div className="field"><label htmlFor="partType">Part type *</label>
          <select id="partType" name="partType" required disabled={disabled} defaultValue="complete-minifigure">
            {Object.entries(PART_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>
        <div className="field"><label htmlFor="theme">Theme *</label>
          <input id="theme" name="theme" required disabled={disabled} placeholder="e.g. Castle, Space, City…" /></div>
        <div className="field"><label htmlFor="setNumber">Set number</label>
          <input id="setNumber" name="setNumber" disabled={disabled} placeholder="e.g. 75192-1" /></div>
        <div className="filters">
          <div className="field"><label htmlFor="bricklink">BrickLink code</label>
            <input id="bricklink" name="bricklink" disabled={disabled} /></div>
          <div className="field"><label htmlFor="rebrickable">Rebrickable code</label>
            <input id="rebrickable" name="rebrickable" disabled={disabled} /></div>
          <div className="field"><label htmlFor="ldraw">LDraw code</label>
            <input id="ldraw" name="ldraw" disabled={disabled} /></div>
        </div>
        <div className="field"><label htmlFor="description">Description *</label>
          <textarea id="description" name="description" required disabled={disabled} rows={4}
            placeholder="What is modelled, how the print was recreated, anything a builder should know." /></div>
        <div className="field"><label htmlFor="license">Licence *</label>
          <select id="license" name="license" required disabled={disabled} defaultValue="CC-BY-4.0">
            {ALLOWED_LICENSES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <small>Applies to your model files. Pick CC0 if anyone may reuse them freely.</small></div>
        <div className="field"><label htmlFor="files">Model files *</label>
          <input id="files" name="files" type="file" multiple required disabled={disabled}
            accept=".ldr,.mpd,.dat,.io,.glb,.png" />
          <small>Source model + optional GLB preview and PNG print texture.</small></div>
        <label className="check">
          <input type="checkbox" name="rightsDeclaration" required disabled={disabled} />
          <span>I created this model myself (or have the right to share it), and I agree to publish it
            under the licence above. I understand it will be moderated before publication. *</span>
        </label>
        <div><button type="submit" disabled={disabled || busy}>
          {disabled ? "Uploads not configured" : busy ? "Submitting…" : "Submit for moderation"}</button></div>
      </form>
    </div>
  );
}
