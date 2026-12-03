import { NextRequest, NextResponse } from "next/server";
import { registrationSchema } from "@/lib/validation";
import { getAdmin } from "@/lib/auth";
import { createParticipantAccount, BridgeError, getParticipants, deleteParticipant, Participant } from "@/lib/bridge";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const parsed = registrationSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "A few details look off. Please check the form and try again.", details: parsed.error.flatten() }, { status: 400 });
    const { aadhaarLast4, ...clean } = parsed.data;
    const email = clean.email.toLowerCase();

    // 1) Create the participant account on the main site (login ID, password, welcome email).
    //    It also rejects an email that already has an account.
    let account;
    try {
      account = await createParticipantAccount({
        name: clean.fullName, email, phone: clean.mobile, whatsapp: clean.whatsapp, gender: clean.gender,
        institute: clean.college, degree: clean.degree === "Other" && clean.otherDegree.trim() ? clean.otherDegree.trim() : clean.degree,
        branch: clean.branch, teamName: clean.participationType === "group" ? clean.teamName : "",
        participationType: clean.participationType, aadhaarLast4
      });
    } catch (error) {
      if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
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
    const { participants, events } = await getParticipants();
    const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();
    const people = q ? participants.filter(p => [p.teamName, p.fullName, p.email, p.college, p.degree, p.branch]
      .some(value => value?.toLowerCase().includes(q))) : participants;
    const grouped = new Map<string, {
      _id: string; teamName: string; teamNameKey?: string;
      participationType: string; createdAt: string; members: Participant[];
    }>();
    for (const p of people) {
      const key = p.participationType === "group" && p.teamNameKey ? `group:${p.teamNameKey}` : `individual:${p._id}`;
      let team = grouped.get(key);
      if (!team) {
        team = {
          _id: key, teamName: p.teamName || (p.participationType === "group" ? "Unnamed group" : "Individual participation"),
          teamNameKey: p.teamNameKey, participationType: p.teamNameKey ? p.participationType : "individual",
          createdAt: p.createdAt, members: []
        };
        grouped.set(key, team);
      }
      team.members.push(p);
      if (new Date(p.createdAt) < new Date(team.createdAt)) team.createdAt = p.createdAt;
    }
    return NextResponse.json({ registrations: Array.from(grouped.values()), events });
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
    if (hasParticipantId) {
      await deleteParticipant(body.participantId as string);
      return NextResponse.json({ ok: true, deletedCount: 1 });
    }
    const { participants } = await getParticipants();
    const members = participants.filter(p => p.participationType === "group" && p.teamNameKey === body.teamNameKey);
    if (!members.length) return NextResponse.json({ error: "Registration not found" }, { status: 404 });
    const results = await Promise.allSettled(members.map(member => deleteParticipant(member._id)));
    const deletedCount = results.filter(result => result.status === "fulfilled").length;
    if (deletedCount !== members.length) {
      return NextResponse.json({ error: `Deleted ${deletedCount} of ${members.length} participants. Retry to delete the remaining participants.` }, { status: 502 });
    }
    return NextResponse.json({ ok: true, deletedCount });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Registration deletion failed", error);
    return NextResponse.json({ error: "Unable to delete registration" }, { status: 500 });
  }
}
