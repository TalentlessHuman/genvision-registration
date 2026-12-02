import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { registrationSchema } from "@/lib/validation";
import { getAdmin } from "@/lib/auth";
import { createParticipantAccount, BridgeError } from "@/lib/bridge";

export const runtime = "nodejs";
const teamKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export async function POST(req: NextRequest) {
  try {
    const parsed = registrationSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "A few details look off. Please check the form and try again.", details: parsed.error.flatten() }, { status: 400 });
    const { aadhaar, ...clean } = parsed.data;
    const email = clean.email.toLowerCase();

    // 1) Create the participant account on the main site (login ID, password, welcome email).
    //    It also rejects an email that already has an account.
    let account;
    try {
      account = await createParticipantAccount({
        name: clean.fullName, email, phone: clean.mobile, whatsapp: clean.whatsapp, gender: clean.gender,
        institute: clean.college, degree: clean.degree === "Other" && clean.otherDegree.trim() ? clean.otherDegree.trim() : clean.degree,
        branch: clean.branch, teamName: clean.participationType === "group" ? clean.teamName : "",
        participationType: clean.participationType, aadhaar
      });
    } catch (error) {
      if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }

    // 2) Keep the admin analytics record. Failure here must not block the participant, who already has an account.
    try {
      await connectDB();
      const { default: ParticipantRegistration } = await import("@/models/ParticipantRegistration");
      const key = clean.participationType === "group" && clean.teamName ? teamKey(clean.teamName) : "";
      const duplicateFilter = key ? { teamNameKey: key, email } : { participationType: "individual", email };
      if (!(await ParticipantRegistration.findOne(duplicateFilter).lean())) {
        await ParticipantRegistration.create({ ...clean, email, teamName: key ? clean.teamName : "", teamNameKey: key, aadhaarLast4: aadhaar.slice(-4) });
      }
    } catch (error: any) {
      if (error?.code !== 11000) console.error("Analytics record failed after account creation", error);
    }

    return NextResponse.json({ ok: true, loginId: account.registrationId, temporaryPassword: account.temporaryPassword, fee: account.fee, paymentToken: account.paymentToken }, { status: 201 });
  } catch (error: any) {
    console.error("Registration submit failed", error);
    return NextResponse.json({
      error: "Something went wrong on our end and your registration didn't go through. Please try again in a moment.",
      ...(process.env.NODE_ENV !== "production" ? { diagnostic: error?.message || String(error) } : {})
    }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await connectDB();
    const { default: ParticipantRegistration } = await import("@/models/ParticipantRegistration");
    const q = new URL(req.url).searchParams.get("q")?.trim();
    const filter: Record<string, any> = {};
    if (q) filter.$or = [
      { teamName: { $regex: q, $options: "i" } }, { fullName: { $regex: q, $options: "i" } },
      { email: { $regex: q, $options: "i" } }, { college: { $regex: q, $options: "i" } },
      { degree: { $regex: q, $options: "i" } }, { branch: { $regex: q, $options: "i" } }
    ];
    const people = await ParticipantRegistration.find(filter).sort({ createdAt: -1 }).limit(10000).lean();
    const grouped = new Map<string, any>();
    for (const p of people as any[]) {
      const key = p.participationType === "group" && p.teamNameKey ? `group:${p.teamNameKey}` : `individual:${p._id}`;
      if (!grouped.has(key)) grouped.set(key, { _id: key, teamName: p.participationType === "group" && p.teamName ? p.teamName : "Individual participation", teamNameKey: p.participationType === "group" ? p.teamNameKey : undefined, participationType: p.participationType || "group", createdAt: p.createdAt, members: [] });
      const team = grouped.get(key);
      team.members.push(p);
      if (new Date(p.createdAt) < new Date(team.createdAt)) team.createdAt = p.createdAt;
    }
    return NextResponse.json({ registrations: Array.from(grouped.values()) });
  } catch (error) {
    console.error("Registration fetch failed", error);
    return NextResponse.json({ error: "Unable to load registrations" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { participantId?: unknown; teamNameKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid deletion request" }, { status: 400 });
  }

  const hasParticipantId = typeof body?.participantId === "string";
  const hasTeamNameKey = typeof body?.teamNameKey === "string";
  if (hasParticipantId === hasTeamNameKey) {
    return NextResponse.json({ error: "Provide either a participant ID or a group key" }, { status: 400 });
  }

  if (hasParticipantId && !/^[a-f\d]{24}$/i.test(body.participantId as string)) {
    return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });
  }
  if (hasTeamNameKey && !(body.teamNameKey as string).trim()) {
    return NextResponse.json({ error: "Invalid group key" }, { status: 400 });
  }

  try {
    await connectDB();
    const { default: ParticipantRegistration } = await import("@/models/ParticipantRegistration");
    const result = hasParticipantId
      ? await ParticipantRegistration.deleteOne({ _id: body.participantId })
      : await ParticipantRegistration.deleteMany({ participationType: "group", teamNameKey: body.teamNameKey });
    if (!result.deletedCount) return NextResponse.json({ error: "Registration not found" }, { status: 404 });
    return NextResponse.json({ ok: true, deletedCount: result.deletedCount });
  } catch (error) {
    console.error("Registration deletion failed", error);
    return NextResponse.json({ error: "Unable to delete registration" }, { status: 500 });
  }
}
