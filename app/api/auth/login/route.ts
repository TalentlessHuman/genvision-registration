import { NextRequest, NextResponse } from "next/server";
import { createAdminToken, adminCookieName } from "@/lib/auth";

export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  const expectedEmail = process.env.ADMIN_EMAIL || "";
  const expectedPassword = process.env.ADMIN_PASSWORD || "";
  if (!expectedEmail || !expectedPassword || email?.toLowerCase() !== expectedEmail.toLowerCase() || password !== expectedPassword) {
    return NextResponse.json({ error: "Invalid admin credentials" }, { status: 401 });
  }
  const token = await createAdminToken(expectedEmail);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(adminCookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
