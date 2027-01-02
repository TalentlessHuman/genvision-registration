import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { BridgeError, confirmRoomPayment } from "@/lib/bridge";

export const runtime = "nodejs";

// Checks Razorpay for a started room (₹663) payment and confirms the room only if Razorpay shows it was captured in full.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const { res: denied } = await requireAdmin("accommodation");
  if (denied) return denied;
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });
  try {
    const payment = await confirmRoomPayment(params.id);
    return NextResponse.json({ ok: true, ...payment });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Room payment confirmation failed", error);
    return NextResponse.json({ error: "Could not confirm the room payment." }, { status: 500 });
  }
}
