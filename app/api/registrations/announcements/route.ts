import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { announcementRequest } from "@/lib/bridge";
import { cleanAnnouncement, failure } from "./shared";

export const runtime = "nodejs";

export async function GET() {
  const { admin, res: denied } = await requireAdmin("announcements");
  if (denied) return denied;
  try {
    const data = await announcementRequest("GET");
    return NextResponse.json({ announcements: data.announcements || [] });
  } catch (error) {
    return failure(error, "list");
  }
}

export async function POST(req: NextRequest) {
  const { admin, res: denied } = await requireAdmin("announcements");
  if (denied) return denied;
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const { data, error } = cleanAnnouncement(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const result = await announcementRequest("POST", "", data);
    console.info(`Announcement published by ${admin.email}`);
    return NextResponse.json({ ok: true, announcement: result.announcement });
  } catch (err) {
    return failure(err, "create");
  }
}
