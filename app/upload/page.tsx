import type { Metadata } from "next";
import UploadForm from "../../components/UploadForm";
import { isSupabaseConfigured } from "../../lib/supabase";

export const metadata: Metadata = {
  title: "Upload a model",
  description: "Contribute a complete minifigure or printed part model (LDraw / BrickLink Studio). Free account, moderated submissions.",
  alternates: { canonical: "/upload" },
};
export const dynamic = "force-dynamic";

export default function UploadPage() {
  return (
    <>
      <h1>Upload a model</h1>
      <p className="lede">Share a complete minifigure or a printed part you modelled.
        Submissions are checked by a moderator, then published into the portable archive
        with your name and licence.</p>
      <UploadForm configured={isSupabaseConfigured()} />
    </>
  );
}
