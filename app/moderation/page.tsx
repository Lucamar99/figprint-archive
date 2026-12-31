import type { Metadata } from "next";
import ModerationClient from "../../components/ModerationClient";
import { isSupabaseConfigured } from "../../lib/supabase";

export const metadata: Metadata = { title: "Moderation", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function ModerationPage() {
  return (
    <>
      <h1>Moderation queue</h1>
      <p className="lede">Approve a submission to export it into the portable GitHub archive,
        or reject it. Nothing reaches the public catalogue without approval.</p>
      <ModerationClient configured={isSupabaseConfigured()} />
    </>
  );
}
