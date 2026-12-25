import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { BridgeError, deleteAdminUser, updateAdminUser } from "@/lib/bridge";

export const runtime = "nodejs";
const fail = (error: unknown, what: string) => {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(what, error);
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
};
const validId = (id: string) => /^[a-f\d]{24}$/i.test(id);

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { admin, res: denied } = await requireAdmin("users");
  if (denied) return denied;
  if (!validId(params.id)) return NextResponse.json({ error: "Invalid account." }, { status: 400 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (params.id === admin.uid && (("role" in body && body.role !== "tech") || body.active === false)) return NextResponse.json({ error: "You can't remove your own Tech access." }, { status: 400 });
  try {
    const user = await updateAdminUser(params.id, body);
    console.info(`Admin account ${user.email} updated by ${admin.email}`);
    return NextResponse.json({ user });
  } catch (e) { return fail(e, "Admin user update failed"); }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { admin, res: denied } = await requireAdmin("users");
  if (denied) return denied;
  if (!validId(params.id)) return NextResponse.json({ error: "Invalid account." }, { status: 400 });
  if (params.id === admin.uid) return NextResponse.json({ error: "You can't delete your own account." }, { status: 400 });
  try {
    await deleteAdminUser(params.id);
    console.info(`Admin account ${params.id} deleted by ${admin.email}`);
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e, "Admin user delete failed"); }
}
