import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkAdminUser } from "./bridge";
import { type Role, type Cap, can } from "./roles";

const secretText = process.env.JWT_SECRET;
if (!secretText) throw new Error("JWT_SECRET is not configured");
const secret = new TextEncoder().encode(secretText);
const COOKIE = "genvision_admin_token";

export type Admin = { email: string; role: Role; eventId: string; uid: string; name: string };

// uid is empty for the main tech login (ADMIN_EMAIL / ADMIN_PASSWORD); other accounts live on the main site.
export async function createAdminToken(user: { email: string; role: Role; eventId?: string; uid?: string; name?: string }) {
  return new SignJWT({ email: user.email, role: "admin", type: "admin", access: user.role, eventId: user.eventId || "", uid: user.uid || "", name: user.name || "" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.email)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

// Accounts can be switched off or changed by tech; recheck them with the main site at most once a minute.
const checked = new Map<string, { at: number; user: Admin | null }>();
async function current(uid: string, fallback: Admin): Promise<Admin | null> {
  const hit = checked.get(uid);
  if (hit && Date.now() - hit.at < 60_000) return hit.user;
  let user: Admin | null = fallback;
  try {
    const u = await checkAdminUser(uid);
    user = u ? { email: u.email, role: u.role, eventId: u.eventId || "", uid, name: u.name || "" } : null;
  } catch { /* main site asleep or unreachable: keep the signed details for now */ }
  checked.set(uid, { at: Date.now(), user });
  return user;
}

export async function getAdmin(): Promise<Admin | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (payload.role !== "admin" && payload.type !== "admin") return null;
    const access = String(payload.access || "tech") as Role; // tokens from before roles were added are the tech login
    const admin: Admin = { email: String(payload.email || payload.sub || ""), role: access, eventId: String(payload.eventId || ""), uid: String(payload.uid || ""), name: String(payload.name || "") };
    return admin.uid ? await current(admin.uid, admin) : admin;
  } catch { return null; }
}

// For API routes: the signed-in admin if their role allows this, otherwise a ready 401/403 reply.
export async function requireAdmin(cap: Cap, eventId?: string): Promise<{ admin: Admin; res?: undefined } | { admin?: undefined; res: NextResponse }> {
  const admin = await getAdmin();
  if (!admin) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(admin, cap, eventId)) return { res: NextResponse.json({ error: "Your account does not have access to this." }, { status: 403 }) };
  return { admin };
}

export const adminCookieName = COOKIE;
