import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, getEmailLog } from "@/lib/bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const days = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 7));
  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase().slice(0, 180);
  try {
    return NextResponse.json(await getEmailLog(days, email));
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Email log request failed", error);
    return NextResponse.json({ error: "Could not load the email log." }, { status: 500 });
  }
}
