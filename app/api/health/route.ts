import { NextResponse } from "next/server";
import { MAIN_SITE } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const response = await fetch(`${MAIN_SITE}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (response.ok) return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Main Genvision health check failed", error);
  }
  return NextResponse.json({ ok: false, error: "Main Genvision service is unavailable" }, { status: 503 });
}
