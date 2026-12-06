import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, previewEmail } from "@/lib/bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shows the email as one participant would receive it, with placeholders filled in.
export async function POST(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const str = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
  try {
    const preview = await previewEmail({
      id: str(body?.id, 24), subject: str(body?.subject, 200), message: str(body?.message, 10000),
      signName: str(body?.signName, 80), signRole: str(body?.signRole, 80),
      attachments: Array.isArray(body?.attachments) ? body.attachments.slice(0, 5) : []
    });
    return NextResponse.json(preview);
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Email preview failed", error);
    return NextResponse.json({ error: "Could not prepare the preview." }, { status: 500 });
  }
}
