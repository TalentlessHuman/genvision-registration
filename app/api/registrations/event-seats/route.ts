import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, setEventSeats } from "@/lib/bridge";

export const runtime = "nodejs";

// Sets an event's seat limit: { eventId, seats } (students; 0 = no limit).
export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { eventId?: unknown; seats?: unknown; seatMode?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const eventId = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  const seats = Number(body?.seats);
  if (!eventId || eventId.length > 200) return NextResponse.json({ error: "Choose an event." }, { status: 400 });
  if (!Number.isInteger(seats) || seats < 0 || seats > 100000) return NextResponse.json({ error: "Enter a whole number of seats (0 for no limit)." }, { status: 400 });
  const seatMode = body?.seatMode === "entries" || body?.seatMode === "students" ? body.seatMode : undefined;
  try {
    const result = await setEventSeats(eventId, seats, seatMode);
    console.info(`Seats for ${eventId} set to ${seats} by ${admin.email}`);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Seat update failed", error);
    return NextResponse.json({ error: "Could not update the seats." }, { status: 500 });
  }
}
