import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, setBlockedContacts } from "@/lib/bridge";

export const runtime = "nodejs";

export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { contacts?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const contacts = Array.isArray(body?.contacts) ? body.contacts.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean).slice(0, 500) : null;
  if (!contacts) return NextResponse.json({ error: "Send a list of emails or mobile numbers." }, { status: 400 });
  try {
    const blockedContacts = await setBlockedContacts(contacts);
    console.info(`Blocked list updated by ${admin.email} (${blockedContacts.length} entries)`);
    return NextResponse.json({ ok: true, blockedContacts });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Blocked list update failed", error);
    return NextResponse.json({ error: "Could not update the blocked list." }, { status: 500 });
  }
}
