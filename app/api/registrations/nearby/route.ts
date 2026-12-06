import { NextRequest, NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { BridgeError, nearbyRequest } from "@/lib/bridge";

export const runtime = "nodejs";

function failure(error: unknown) {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("Nearby places request failed", error);
  return NextResponse.json({ error: "Could not update the nearby places." }, { status: 500 });
}

export async function GET() {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await nearbyRequest("GET"));
  } catch (error) {
    return failure(error);
  }
}

// Saves the whole list. The main site checks and trims every field.
export async function PUT(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (!Array.isArray(body?.items)) return NextResponse.json({ error: "Send the list of places." }, { status: 400 });
  try {
    const result = await nearbyRequest("PUT", { title: String(body.title || ""), intro: String(body.intro || ""), items: body.items });
    console.info(`Nearby places saved by ${admin.email}`);
    return NextResponse.json(result);
  } catch (error) {
    return failure(error);
  }
}
