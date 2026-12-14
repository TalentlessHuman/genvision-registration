import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, changeParticipantEmail } from "@/lib/bridge";

export const runtime = "nodejs";

// Fixes a mistyped email and re-sends the welcome email (with a new temporary password) to the new address.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });
  let body: { email?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  if (!email) return NextResponse.json({ error: "Enter the new email address." }, { status: 400 });
  try {
    const result = await changeParticipantEmail(params.id, email);
    console.info(`Email for participant ${params.id} changed by ${admin.email}`);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Email change failed", error);
    return NextResponse.json({ error: "Could not change the email." }, { status: 500 });
  }
}
