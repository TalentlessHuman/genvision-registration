import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, rebalanceAccommodation } from "@/lib/bridge";

export const runtime = "nodejs";

export async function POST() {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const moved = await rebalanceAccommodation();
    return NextResponse.json({ ok: true, ...moved });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Waitlist update failed", error);
    return NextResponse.json({ error: "Could not update the waitlist." }, { status: 500 });
  }
}
