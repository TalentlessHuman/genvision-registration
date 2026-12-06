import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { announcementRequest } from "@/lib/bridge";
import { cleanAnnouncement, failure } from "../shared";

export const runtime = "nodejs";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid announcement" }, { status: 400 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const { data, error } = cleanAnnouncement(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const result = await announcementRequest("PUT", params.id, data);
    console.info(`Announcement ${params.id} edited by ${admin.email}`);
    return NextResponse.json({ ok: true, announcement: result.announcement });
  } catch (err) {
    return failure(err, "update");
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid announcement" }, { status: 400 });
  try {
    await announcementRequest("DELETE", params.id);
    console.info(`Announcement ${params.id} deleted by ${admin.email}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "delete");
  }
}
