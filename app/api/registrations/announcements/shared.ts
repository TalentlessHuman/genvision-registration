import { NextResponse } from "next/server";
import { BridgeError } from "@/lib/bridge";

export const CATEGORIES = ["Important", "Event Update", "General", "Registration", "Schedule"];

// Keeps only the fields an announcement has, trimmed to sensible lengths.
export function cleanAnnouncement(body: any): { data?: Record<string, unknown>; error?: string } {
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const title = text(body?.title, 200);
  const description = text(body?.description, 4000);
  if (!title) return { error: "Enter a title." };
  if (!description) return { error: "Enter the announcement message." };
  const category = CATEGORIES.includes(body?.category) ? body.category : "General";
  const linkLabel = text(body?.linkLabel, 60);
  const linkUrl = text(body?.linkUrl, 500);
  if (linkUrl && !/^(https?:\/\/|\/)\S*$/i.test(linkUrl)) return { error: "The button link must start with https://, http:// or /." };
  const date = body?.publishDate ? new Date(body.publishDate) : new Date();
  if (Number.isNaN(date.getTime())) return { error: "Choose a valid publish date." };
  return { data: { title, description, category, publishDate: date.toISOString(), pinned: body?.pinned === true, linkLabel, linkUrl } };
}

export function failure(error: unknown, what: string) {
  if (error instanceof BridgeError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(`Announcement ${what} failed`, error);
  return NextResponse.json({ error: "Could not update announcements." }, { status: 500 });
}
