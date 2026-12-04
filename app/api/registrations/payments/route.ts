import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, setPayments } from "@/lib/bridge";

export const runtime = "nodejs";

export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { paused?: unknown; message?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (typeof body?.paused !== "boolean") return NextResponse.json({ error: "Choose whether payments are paused." }, { status: 400 });
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 300) : undefined;
  try {
    const payments = await setPayments({ paused: body.paused, ...(message !== undefined && { message }) });
    console.info(`Payments ${body.paused ? "paused" : "resumed"} by ${admin.email}`);
    return NextResponse.json({ ok: true, payments });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Payments update failed", error);
    return NextResponse.json({ error: "Could not update payments." }, { status: 500 });
  }
}
