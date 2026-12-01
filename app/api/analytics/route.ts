import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/db";

export const runtime = "nodejs";
export async function GET() {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await connectDB();
    const { default: ParticipantRegistration } = await import("@/models/ParticipantRegistration");
    const members: any[] = await ParticipantRegistration.find().lean();
    const count = (key: string) => Object.entries(members.reduce((a: Record<string, number>, m: any) => { const v = String(m[key] || "Not specified"); a[v] = (a[v] || 0) + 1; return a; }, {} as Record<string, number>)).map(([name, value]) => ({ name, value: Number(value) })).sort((a,b) => b.value-a.value);
    const uniqueTeams = new Set(members.filter(m => m.participationType === "group" && m.teamNameKey).map(m => m.teamNameKey));
    const byDay = Object.entries(members.reduce((a: Record<string, number>, m: any) => { const d = new Date(m.createdAt).toISOString().slice(0,10); a[d] = (a[d] || 0) + 1; return a; }, {} as Record<string, number>)).sort(([a],[b]) => a.localeCompare(b)).map(([date,value]) => ({ date, value: Number(value) }));
    return NextResponse.json({
      totalTeams: uniqueTeams.size, totalParticipants: members.length, individualParticipants: members.filter(m => m.participationType === "individual").length, groupParticipants: members.filter(m => m.participationType === "group").length,
      totalColleges: new Set(members.map(m => String(m.college).toLowerCase().trim())).size,
      gender: count("gender"), degree: count("degree"), colleges: count("college").slice(0,10),
      branches: count("branch").slice(0,10), teams: count("teamName").filter(x => x.name && x.name !== "Not specified").slice(0,10), registrationsByDay: byDay
    });
  } catch (error) {
    console.error("Analytics failed", error);
    return NextResponse.json({ error: "Unable to load analytics" }, { status: 500 });
  }
}
