import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, getEmailJob, startEmail } from "@/lib/bridge";
import type { EmailAttachment } from "@/lib/bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: unknown) => {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("Email centre request failed", error);
  return NextResponse.json({ error: "The email service is unavailable." }, { status: 500 });
};

export async function POST(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { ids?: unknown; subject?: unknown; message?: unknown; signName?: unknown; signRole?: unknown; attachments?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id)) : [];
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const signName = typeof body?.signName === "string" ? body.signName.trim().slice(0, 80) : "";
  const signRole = typeof body?.signRole === "string" ? body.signRole.trim().slice(0, 80) : "";
  const attachments: EmailAttachment[] = Array.isArray(body?.attachments)
    ? body.attachments.filter((a): a is EmailAttachment => !!a && typeof (a as EmailAttachment).url === "string" && typeof (a as EmailAttachment).name === "string").slice(0, 5)
    : [];
  if (!ids.length) return NextResponse.json({ error: "Choose at least one recipient." }, { status: 400 });
  if (!subject || subject.length > 200) return NextResponse.json({ error: "Enter a subject of up to 200 characters." }, { status: 400 });
  if (!message || message.length > 10000) return NextResponse.json({ error: "Enter a message of up to 10,000 characters." }, { status: 400 });
  try {
    const job = await startEmail(ids, subject, message, signName, signRole, attachments);
    console.info(`Email "${subject}" to ${job.total} participants started by ${admin.email}`);
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return fail(error); }
}

export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("job") || "";
  if (!/^[a-f\d-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid email job" }, { status: 400 });
  try { return NextResponse.json({ job: await getEmailJob(id) }); } catch (error) { return fail(error); }
}
