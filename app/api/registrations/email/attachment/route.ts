import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, uploadEmailAttachment } from "@/lib/bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

// Uploads a file (PDF or image, up to 10 MB) to attach to an admin email as a download link.
export async function POST(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let file: FormDataEntryValue | null;
  try { file = (await req.formData()).get("file"); } catch { return NextResponse.json({ error: "Invalid upload" }, { status: 400 }); }
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose a file to attach." }, { status: 400 });
  if (file.size > 10 * 1024 * 1024 || !ALLOWED.includes(file.type)) return NextResponse.json({ error: "Attach a PDF, JPG, PNG or WebP file up to 10 MB." }, { status: 400 });
  try {
    const attachment = await uploadEmailAttachment(file);
    console.info(`Email attachment "${attachment.name}" uploaded by ${admin.email}`);
    return NextResponse.json({ attachment }, { status: 201 });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Email attachment upload failed", error);
    return NextResponse.json({ error: "The file could not be uploaded. Try again." }, { status: 500 });
  }
}
