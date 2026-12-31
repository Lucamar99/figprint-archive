import { NextResponse } from "next/server";
import { isSupabaseConfigured, serverSupabaseAsUser } from "../../../lib/supabase";
import { validateUploadFile, validateSubmissionMeta, checkQuota, sha256Hex } from "../../../lib/validation";
import { rateLimit } from "../../../lib/rate-limit";

const fail = (status: number, errors: string[]) => NextResponse.json({ errors }, { status });

/**
 * Server-side upload gate. Re-validates everything (never trusts the client),
 * enforces quotas, deduplicates by SHA-256, then stores files in the private
 * Supabase Storage bucket and a `pending` row for moderation.
 * Acts as the signed-in user (RLS); no service-role key is used.
 */
export async function POST(req: Request) {
  if (!isSupabaseConfigured()) return fail(503, ["Uploads are not configured yet."]);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!rateLimit(`upload:${ip}`, 10, 60_000)) return fail(429, ["Too many upload attempts; wait a minute and retry."]);

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return fail(401, ["Sign in to upload."]);
  const supabase = serverSupabaseAsUser(token);
  if (!supabase) return fail(503, ["Uploads are not configured yet."]);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return fail(401, ["Your session has expired; sign in again."]);
  const user = userData.user;

  let form: FormData;
  try { form = await req.formData(); } catch { return fail(400, ["Invalid form data."]); }
  const meta = {
    title: String(form.get("title") ?? ""), character: String(form.get("character") ?? ""),
    partType: String(form.get("partType") ?? ""), theme: String(form.get("theme") ?? ""),
    setNumber: String(form.get("setNumber") ?? "") || undefined,
    bricklink: String(form.get("bricklink") ?? "") || undefined,
    rebrickable: String(form.get("rebrickable") ?? "") || undefined,
    ldraw: String(form.get("ldraw") ?? "") || undefined,
    license: String(form.get("license") ?? ""), description: String(form.get("description") ?? ""),
    rightsDeclaration: form.get("rightsDeclaration") === "true",
  };
  const metaErrors = validateSubmissionMeta(meta);
  if (metaErrors.length) return fail(400, metaErrors);

  const rawFiles = form.getAll("files").filter((f): f is File => f instanceof File);
  const checked = [];
  for (const f of rawFiles) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const result = validateUploadFile({ name: f.name, type: f.type, size: f.size, bytes });
    if (!result.ok) return fail(400, result.errors.map((e) => `${f.name}: ${e}`));
    checked.push({ file: f, bytes, safeName: result.safeName, sha256: await sha256Hex(bytes) });
  }
  const totalBytes = checked.reduce((n, c) => n + c.bytes.length, 0);

  // Quota: current pending submissions for this user.
  const { data: pending, error: pendingError } = await supabase
    .from("submissions").select("id, total_bytes").eq("owner_id", user.id).eq("status", "pending");
  if (pendingError) return fail(500, ["Could not check your upload quota. Please retry."]);
  const quotaErrors = checkQuota(
    { pendingCount: pending?.length ?? 0, pendingBytes: (pending ?? []).reduce((n, r) => n + (r.total_bytes ?? 0), 0) },
    totalBytes, checked.length);
  if (quotaErrors.length) return fail(403, quotaErrors);

  // Dedupe: identical file already submitted (by anyone) -> point at existing.
  const { data: dupes } = await supabase.from("submission_files")
    .select("sha256").in("sha256", checked.map((c) => c.sha256));
  if (dupes && dupes.length > 0) {
    return fail(409, ["One of these files is already in the archive/queue (identical SHA-256). Shared components are referenced, not re-uploaded."]);
  }

  const { data: submission, error: insertError } = await supabase.from("submissions").insert({
    owner_id: user.id, title: meta.title, character: meta.character, part_type: meta.partType,
    theme: meta.theme, set_number: meta.setNumber ?? null,
    bricklink_code: meta.bricklink ?? null, rebrickable_code: meta.rebrickable ?? null,
    ldraw_code: meta.ldraw ?? null, license: meta.license, description: meta.description,
    status: "pending", total_bytes: totalBytes,
  }).select("id").single();
  if (insertError || !submission) return fail(500, ["Could not save the submission. Please retry."]);

  const uploadedPaths: string[] = [];
  for (const c of checked) {
    const path = `${user.id}/${submission.id}/${c.safeName}`;
    const { error } = await supabase.storage.from("submissions")
      .upload(path, c.bytes, { contentType: c.file.type || "application/octet-stream", upsert: false });
    if (error) {
      await supabase.storage.from("submissions").remove(uploadedPaths);
      await supabase.from("submissions").delete().eq("id", submission.id);
      return fail(500, ["File storage failed; nothing was submitted. Please retry."]);
    }
    uploadedPaths.push(path);
    const { error: fileError } = await supabase.from("submission_files").insert({
      submission_id: submission.id, owner_id: user.id, file_name: c.safeName,
      storage_path: path, size_bytes: c.bytes.length, sha256: c.sha256,
      content_type: c.file.type || "application/octet-stream",
    });
    if (fileError) {
      await supabase.storage.from("submissions").remove(uploadedPaths);
      await supabase.from("submissions").delete().eq("id", submission.id);
      return fail(500, ["Could not record the uploaded files; nothing was submitted. Please retry."]);
    }
  }
  return NextResponse.json({ id: submission.id, status: "pending" }, { status: 201 });
}
