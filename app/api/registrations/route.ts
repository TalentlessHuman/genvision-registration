import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { registrationSchema } from "@/lib/validation";
import { getAdmin } from "@/lib/auth";

export const runtime = "nodejs";
const teamKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export async function POST(req: NextRequest) {
  try {
    const parsed = registrationSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "A few details look off. Please check the form and try again.", details: parsed.error.flatten() }, { status: 400 });
    await connectDB();
    const { default: ParticipantRegistration } = await import("@/models/ParticipantRegistration");
    const clean = parsed.data;
    const key = clean.participationType === "group" && clean.teamName ? teamKey(clean.teamName) : "";
    const duplicateFilter = key
      ? { teamNameKey: key, email: clean.email.toLowerCase() }
      : { participationType: "individual", email: clean.email.toLowerCase() };
    const duplicate = await ParticipantRegistration.findOne(duplicateFilter).lean();
    if (duplicate) return NextResponse.json({ error: key ? "Good news: this email is already registered under this team name, so there's nothing more to do." : "Good news: this email is already registered for individual participation, so there's nothing more to do." }, { status: 409 });
    const doc = await ParticipantRegistration.create({ ...clean, teamName: key ? clean.teamName : "", teamNameKey: key });
    return NextResponse.json({ ok: true, registrationId: doc._id }, { status: 201 });
  } catch (error: any) {
    if (error?.code === 11000) return NextResponse.json({ error: "Good news: this email is already registered under this team name, so there's nothing more to do." }, { status: 409 });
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
