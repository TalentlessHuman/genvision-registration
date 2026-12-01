import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const secretText = process.env.JWT_SECRET;
if (!secretText) throw new Error("JWT_SECRET is not configured");
const secret = new TextEncoder().encode(secretText);
const COOKIE = "genvision_admin_token";

export async function createAdminToken(email: string) {
  // Keep the same JWT signing secret as the existing Genvision admin backend.
  // Confirm token claims/algorithm against that backend before switching production traffic.
  return new SignJWT({ email, role: "admin", type: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(email)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret);
}

export async function getAdmin() {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (payload.role !== "admin" && payload.type !== "admin") return null;
    return { email: String(payload.email || payload.sub || "") };
  } catch { return null; }
}

export const adminCookieName = COOKIE;
