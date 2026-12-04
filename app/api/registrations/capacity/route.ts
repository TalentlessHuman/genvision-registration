import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, setAccommodationCapacity } from "@/lib/bridge";

export const runtime = "nodejs";

const parse = (value: unknown) => value === undefined ? undefined : Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100000 ? value as number : null;

export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { male?: unknown; female?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const male = parse(body?.male), female = parse(body?.female);
  if (male === null || female === null || (male === undefined && female === undefined)) {
    return NextResponse.json({ error: "Enter whole numbers for the male and female room limits." }, { status: 400 });
  }
  try {
    const accommodationCapacity = await setAccommodationCapacity({ male, female });
    return NextResponse.json({ ok: true, accommodationCapacity });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Capacity update failed", error);
    return NextResponse.json({ error: "Could not save the room limits." }, { status: 500 });
  }
}
