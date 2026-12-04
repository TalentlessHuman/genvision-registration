import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, fetchCollegeId } from "@/lib/bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return NextResponse.json({ error: "Invalid participant ID" }, { status: 400 });
  try {
    const upstream = await fetchCollegeId(params.id);
    const type = (upstream.headers.get("content-type") || "").split(";")[0].trim();
    if (!ALLOWED.has(type)) return NextResponse.json({ error: "Unsupported document type." }, { status: 502 });
    const disposition = upstream.headers.get("content-disposition") || "inline";
    return new NextResponse(await upstream.arrayBuffer(), {
      headers: {
        "Content-Type": type,
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer"
      }
    });
  } catch (error) {
    if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("College ID fetch failed", error);
    return NextResponse.json({ error: "Could not load the College ID Card." }, { status: 500 });
  }
}
