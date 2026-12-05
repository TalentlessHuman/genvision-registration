import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, confirmRazorpayPayment } from "@/lib/bridge";

export const runtime = "nodejs";

// Checks Razorpay for a pending payment and marks it paid only if Razorpay shows it was captured in full.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });
  try {
    const payment = await confirmRazorpayPayment(params.id);
    return NextResponse.json({ ok: true, ...payment });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Payment confirmation failed", error);
    return NextResponse.json({ error: "Could not confirm the payment." }, { status: 500 });
  }
}
