import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { BridgeError, createAdminUser, listAdminUsers } from "@/lib/bridge";

export const runtime = "nodejs";
const fail = (error: unknown, what: string) => {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(what, error);
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
};

export async function GET() {
  const { res: denied } = await requireAdmin("users");
  if (denied) return denied;
  try { return NextResponse.json({ users: await listAdminUsers() }); } catch (e) { return fail(e, "Admin users fetch failed"); }
}

export async function POST(req: NextRequest) {
  const { admin, res: denied } = await requireAdmin("users");
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const user = await createAdminUser(body);
    console.info(`Admin account ${user.email} (${user.role}${user.eventId ? ` · ${user.eventId}` : ""}) created by ${admin.email}`);
    return NextResponse.json({ user }, { status: 201 });
  } catch (e) { return fail(e, "Admin user create failed"); }
}
