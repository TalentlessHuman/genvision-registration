import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, updateAccommodation } from "@/lib/bridge";

export const runtime = "nodejs";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });

  let body: { status?: unknown; location?: unknown; reason?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const status = body?.status;
  if (status !== "pending" && status !== "waitlisted" && status !== "allotted" && status !== "cancelled") {
    return NextResponse.json({ error: "Choose a valid accommodation status." }, { status: 400 });
  }
  const location = typeof body.location === "string" ? body.location.trim().slice(0, 160) : "";
  const reason = status === "cancelled" && typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (status === "allotted" && !location) return NextResponse.json({ error: "Enter the hostel name and room number." }, { status: 400 });

  try {
    const accommodation = await updateAccommodation(params.id, status, location, reason);
    return NextResponse.json({ ok: true, accommodation });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Accommodation update failed", error);
    return NextResponse.json({ error: "Could not update accommodation." }, { status: 500 });
  }
}
