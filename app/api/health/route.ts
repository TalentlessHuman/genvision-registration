import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";

export const runtime = "nodejs";
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json({ ok: true, database: "genvision27", message: "MongoDB connection successful" });
  } catch (error: any) {
    console.error("Health check failed", error);
    return NextResponse.json({
      ok: false,
      error: error?.message || "Database connection failed"
    }, { status: 503 });
  }
}
