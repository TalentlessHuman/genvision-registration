import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { can } from "@/lib/roles";
import { BridgeError, eventTeamRequest } from "@/lib/bridge";

export const runtime = "nodejs";

// Admin team-making: { eventId, action: "add", teamName, participantIds } or { eventId, action: "remove", participantId }.
export async function POST(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { eventId?: unknown; action?: unknown; teamName?: unknown; participantIds?: unknown; participantId?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const eventId = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  if (!eventId || eventId.length > 200) return NextResponse.json({ error: "Choose an event." }, { status: 400 });
  if (!can(admin, "event", eventId)) return NextResponse.json({ error: "Your account does not have access to this event." }, { status: 403 });
  try {
    if (body.action === "add") {
      const teamName = typeof body.teamName === "string" ? body.teamName.trim().slice(0, 100) : "";
      const ids = Array.isArray(body.participantIds) ? body.participantIds.filter((id): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id)) : [];
      if (!teamName) return NextResponse.json({ error: "Enter a team name." }, { status: 400 });
      if (!ids.length) return NextResponse.json({ error: "Choose at least one participant." }, { status: 400 });
      const result = await eventTeamRequest(eventId, "", { teamName, participantIds: ids });
      console.info(`Team "${teamName}" for ${eventId} updated by ${admin.email}`);
      return NextResponse.json(result);
    }
    if (body.action === "remove") {
      const id = typeof body.participantId === "string" && /^[a-f\d]{24}$/i.test(body.participantId) ? body.participantId : "";
      if (!id) return NextResponse.json({ error: "Invalid participant." }, { status: 400 });
      return NextResponse.json(await eventTeamRequest(eventId, "/remove", { participantId: id }));
    }
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Team update failed", error);
    return NextResponse.json({ error: "Could not update the team." }, { status: 500 });
  }
}
