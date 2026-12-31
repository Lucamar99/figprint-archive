"use client";
import { useEffect, useState } from "react";
import { browserSupabase } from "../lib/supabase";
import { transition, exportToArchive, type Submission } from "../lib/moderation";

const DEMO_QUEUE: Submission[] = [
  { id: "demo-1", status: "pending", title: "DEMO — Castle Guard Torso", character: "Demo Guard",
    partType: "torso", theme: "Demo", setNumber: null, author: "Demo contributor", license: "CC0-1.0",
    description: "Fictional demo submission used to show the moderation flow locally.",
    codes: { bricklink: null, rebrickable: null, ldraw: null },
    files: [{ name: "demo-guard-torso.ldr", sizeBytes: 4211, sha256: "a".repeat(64) }],
    submittedAt: "2026-12-31" },
  { id: "demo-2", status: "pending", title: "DEMO — Space Pilot (complete)", character: "Demo Pilot",
    partType: "complete-minifigure", theme: "Demo", setNumber: null, author: "Demo contributor",
    license: "CC-BY-4.0", description: "Fictional demo submission with a GLB preview derivative.",
    codes: { bricklink: null, rebrickable: null, ldraw: null },
    files: [{ name: "demo-pilot.mpd", sizeBytes: 9820, sha256: "b".repeat(64) },
            { name: "preview.glb", sizeBytes: 60331, sha256: "c".repeat(64) }],
    submittedAt: "2026-12-31" },
];

export default function ModerationClient({ configured }: { configured: boolean }) {
  const [queue, setQueue] = useState<Submission[]>(configured ? [] : DEMO_QUEUE);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const supabase = browserSupabase();
    if (!supabase) return;
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) { setError("Sign in (via the Upload page) with a moderator account."); return; }
      const { data: profile } = await supabase.from("profiles")
        .select("role").eq("id", userData.user.id).single();
      setRole(profile?.role ?? "contributor");
      if (profile?.role !== "moderator" && profile?.role !== "admin") {
        setError("This account does not have the moderator role."); return;
      }
      const { data, error: qError } = await supabase.from("submissions")
        .select("*, submission_files(file_name,size_bytes,sha256)")
        .eq("status", "pending").order("created_at");
      if (qError) { setError("Could not load the moderation queue."); return; }
      setQueue((data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id), status: "pending" as const, title: String(r.title),
        character: String(r.character), partType: r.part_type as Submission["partType"],
        theme: String(r.theme), setNumber: (r.set_number as string) ?? null,
        author: String(r.owner_id), license: String(r.license),
        description: String(r.description),
        codes: { bricklink: (r.bricklink_code as string) ?? null,
                 rebrickable: (r.rebrickable_code as string) ?? null,
                 ldraw: (r.ldraw_code as string) ?? null },
        files: ((r.submission_files as { file_name: string; size_bytes: number; sha256: string }[]) ?? [])
          .map((f) => ({ name: f.file_name, sizeBytes: f.size_bytes, sha256: f.sha256 })),
        submittedAt: String(r.created_at ?? "").slice(0, 10),
      })));
    })();
  }, [configured]);

  async function decide(s: Submission, to: "approved" | "rejected") {
    try {
      const updated = transition(s, to);
      if (configured) {
        const supabase = browserSupabase();
        const { error: uError } = supabase
          ? await supabase.from("submissions").update({ status: to }).eq("id", s.id)
          : { error: new Error("not configured") };
        if (uError) { setError("Could not update this submission."); return; }
      }
      setQueue((q) => q.map((x) => (x.id === s.id ? updated : x)));
      setNote(to === "approved"
        ? `Approved “${s.title}”. Download its archive export below and add it to the GitHub archive.`
        : `Rejected “${s.title}”.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid transition."); }
  }

  function downloadExport(s: Submission) {
    const { folder, metadata } = exportToArchive(s);
    const blob = new Blob([JSON.stringify({ folder, "metadata.json": metadata }, null, 2)],
      { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${metadata.slug}-archive-export.json`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      {!configured && (
        <div className="notice" role="status"><strong>Local demo queue.</strong> No Supabase project is
          connected, so this page shows fictional demo submissions and decisions are kept only in
          this browser tab. The real queue is protected by the moderator role and row-level security
          (see README).</div>
      )}
      {configured && role && <p className="meta">Your role: <strong>{role}</strong></p>}
      {error && <div className="notice error" role="alert">{error}</div>}
      {note && <div className="notice ok" role="status">{note}</div>}
      {queue.length === 0 && !error && <div className="empty"><h2>Queue is empty</h2>
        <p>No submissions are waiting for moderation.</p></div>}
      {queue.map((s) => (
        <article className="queue-item" key={s.id}>
          <div><span className={`badge ${s.status === "approved" ? "green" : s.status === "rejected" ? "red" : ""}`}>{s.status}</span>{" "}
            <span className="badge blue">{s.partType}</span></div>
          <h2 style={{ margin: ".4rem 0" }}>{s.title}</h2>
          <p className="meta">{s.character} · {s.theme} · by {s.author} · {s.license} · submitted {s.submittedAt}</p>
          <p>{s.description}</p>
          <ul className="mono">
            {s.files.map((f) => <li key={f.name}>{f.name} ({f.sizeBytes} B, sha256 {f.sha256.slice(0, 10)}…)</li>)}
          </ul>
          <div className="actions">
            {s.status === "pending" && <>
              <button type="button" onClick={() => decide(s, "approved")}>Approve</button>
              <button type="button" className="red" onClick={() => decide(s, "rejected")}>Reject</button>
            </>}
            {s.status === "approved" && (
              <button type="button" className="blue" onClick={() => downloadExport(s)}>
                Download archive export (JSON)</button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
