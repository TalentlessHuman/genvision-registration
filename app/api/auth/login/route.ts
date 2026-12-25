import { NextRequest, NextResponse } from "next/server";
import { createAdminToken, adminCookieName } from "@/lib/auth";
import { BridgeError, loginAdminUser } from "@/lib/bridge";

export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) return NextResponse.json({ error: "Invalid admin credentials" }, { status: 401 });
  const expectedEmail = process.env.ADMIN_EMAIL || "";
  const expectedPassword = process.env.ADMIN_PASSWORD || "";
  let token: string;
  if (expectedEmail && expectedPassword && email.toLowerCase() === expectedEmail.toLowerCase() && password === expectedPassword) {
    // the main admin login (set on the server) is the Tech account with full access
    token = await createAdminToken({ email: expectedEmail, role: "tech" });
  } else {
    try {
      const user = await loginAdminUser(email, password);
      if (!user) return NextResponse.json({ error: "Invalid admin credentials" }, { status: 401 });
      token = await createAdminToken({ email: user.email, role: user.role, eventId: user.eventId, uid: user.id, name: user.name });
    } catch (error) {
      if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status === 401 ? 401 : 502 });
      throw error;
    }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(adminCookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600 });
  return res;
}
