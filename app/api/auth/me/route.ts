import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
export const runtime = "nodejs";
export async function GET() {
  const admin = await getAdmin();
  return NextResponse.json({ authenticated: !!admin, email: admin?.email || null }, { status: admin ? 200 : 401 });
}
