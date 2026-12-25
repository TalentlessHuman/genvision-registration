import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { ROLE_SECTIONS } from "@/lib/roles";
export const runtime = "nodejs";
export async function GET() {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ authenticated: false, email: null }, { status: 401 });
  return NextResponse.json({ authenticated: true, email: admin.email, name: admin.name, role: admin.role, eventId: admin.eventId, sections: ROLE_SECTIONS[admin.role] });
}
