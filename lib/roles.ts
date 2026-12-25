// Who can do what in the registration admin.
//   OC          – Overview, Analytics, Participants, Announcements
//   Hospitality – Accommodation
//   Event       – their own event in the Events tab
//   Tech        – everything, including the Email, Stay & Food and Users tabs
export type Role = "oc" | "hospitality" | "event" | "tech";
export type Section = "overview" | "participants" | "accommodation" | "email" | "announcements" | "nearby" | "events" | "analytics" | "users";
export type Cap =
  | "read"          // load the registration data (filtered per role)
  | "participants"  // participant actions: delete, change email, confirm payment, email one person
  | "controls"      // overview switches: pause registrations / payments, blocked list
  | "analytics" | "announcements" | "accommodation" | "college-id"
  | "event"         // their event: teams (pass the eventId)
  | "seats" | "bulk-email" | "nearby" | "users";

export const ROLE_LABEL: Record<Role, string> = { oc: "OC", hospitality: "Hospitality", event: "Event", tech: "Tech" };
export const ROLE_SECTIONS: Record<Role, Section[]> = {
  oc: ["overview", "participants", "announcements", "analytics"],
  hospitality: ["accommodation"],
  event: ["events"],
  tech: ["overview", "participants", "accommodation", "email", "announcements", "nearby", "events", "analytics", "users"]
};
const ROLE_CAPS: Record<Role, Cap[]> = {
  oc: ["read", "participants", "controls", "analytics", "announcements", "college-id"],
  hospitality: ["read", "accommodation", "college-id"],
  event: ["read", "event"],
  tech: ["read", "participants", "controls", "analytics", "announcements", "accommodation", "college-id", "event", "seats", "bulk-email", "nearby", "users"]
};

export function can(admin: { role: Role; eventId?: string }, cap: Cap, eventId?: string) {
  if (!ROLE_CAPS[admin.role]?.includes(cap)) return false;
  if (cap === "event" && admin.role === "event") return !!admin.eventId && eventId === admin.eventId;
  return true;
}
