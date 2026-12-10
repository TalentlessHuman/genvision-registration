import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, setAccommodationRequests } from "@/lib/bridge";

export const runtime = "nodejs";

export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { closed?: unknown; message?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (typeof body?.closed !== "boolean") return NextResponse.json({ error: "Choose whether accommodation requests are closed." }, { status: 400 });
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 300) : undefined;
  try {
    const accommodationRequests = await setAccommodationRequests({ closed: body.closed, ...(message !== undefined && { message }) });
    console.info(`Accommodation requests ${body.closed ? "closed" : "reopened"} by ${admin.email}`);
    return NextResponse.json({ ok: true, accommodationRequests });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Accommodation requests update failed", error);
    return NextResponse.json({ error: "Could not update accommodation requests." }, { status: 500 });
  }
}
