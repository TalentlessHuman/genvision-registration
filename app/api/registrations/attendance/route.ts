import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { can } from "@/lib/roles";
import { BridgeError, attendanceRequest } from "@/lib/bridge";

export const runtime = "nodejs";
// Event-day check-in for one event: event accounts (their own event) and Tech.
async function guard(eventId: string) {
  const admin = await getAdmin();
  if (!admin) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!eventId || eventId.length > 200) return { res: NextResponse.json({ error: "Choose an event." }, { status: 400 }) };
  if (!can(admin, "event", eventId)) return { res: NextResponse.json({ error: "Your account does not have access to this event." }, { status: 403 }) };
  return { admin };
}
const fail = (error: unknown) => {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("Check-in failed", error);
  return NextResponse.json({ error: "Could not update check-in." }, { status: 500 });
};

export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("eventId")?.trim() || "";
  const { res } = await guard(eventId);
  if (res) return res;
  try { return NextResponse.json(await attendanceRequest("GET", eventId)); } catch (e) { return fail(e); }
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null) as { eventId?: unknown; participantIds?: unknown; present?: unknown } | null;
  const eventId = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  const { admin, res } = await guard(eventId);
  if (res) return res;
  const ids = Array.isArray(body?.participantIds) ? body!.participantIds.filter((id): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id)) : [];
  if (!ids.length) return NextResponse.json({ error: "Choose at least one participant." }, { status: 400 });
  try { return NextResponse.json(await attendanceRequest("PUT", eventId, { participantIds: ids, present: body?.present !== false, by: admin.name || admin.email, eventId })); } catch (e) { return fail(e); }
}
