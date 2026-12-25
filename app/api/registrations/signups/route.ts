import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { BridgeError, setRegistrations } from "@/lib/bridge";

export const runtime = "nodejs";

export async function PUT(req: NextRequest) {
  const { admin, res: denied } = await requireAdmin("controls");
  if (denied) return denied;
  let body: { paused?: unknown; message?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (typeof body?.paused !== "boolean") return NextResponse.json({ error: "Choose whether registrations are paused." }, { status: 400 });
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 300) : undefined;
  try {
    const registrations = await setRegistrations({ paused: body.paused, ...(message !== undefined && { message }) });
    console.info(`Registrations ${body.paused ? "paused" : "resumed"} by ${admin.email}`);
    return NextResponse.json({ ok: true, registrations });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Registrations update failed", error);
    return NextResponse.json({ error: "Could not update registrations." }, { status: 500 });
  }
}
