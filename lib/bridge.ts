import "server-only";
import { MAIN_PORTAL_API } from "./site";

export class BridgeError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export type NewAccount = {
  name: string; email: string; phone: string; whatsapp: string; gender: string;
  institute: string; degree: string; branch: string; teamName: string;
  participationType: "individual" | "group"; aadhaarLast4: string;
};
export type CreatedAccount = {
  registrationId: string; temporaryPassword: string; fee: number; paymentToken: string;
};

// Creates the participant account on the main Genvision site (same database, same login ID rule,
// same welcome email). Server-to-server only; the shared secret never reaches the browser.
export async function createParticipantAccount(payload: NewAccount): Promise<CreatedAccount> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) {
    console.error("REGISTRATION_BRIDGE_SECRET is not configured");
    throw new BridgeError("Registration is temporarily unavailable. Please try again shortly.", 500);
  }
  let res: Response;
  try {
    res = await fetch(`${MAIN_PORTAL_API}/external/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(payload),
      cache: "no-store",
      // The main site can take a while to wake up on free hosting.
      signal: AbortSignal.timeout(75000)
    });
  } catch (error) {
    console.error("Main site unreachable", error);
    throw new BridgeError("We couldn't reach the Genvision server just now. Please try again in a minute.", 502);
  }
  const data = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    if (res.status === 401) console.error("Main site rejected the bridge secret. Check REGISTRATION_BRIDGE_SECRET on both services.");
    // 503 with registrationsPaused: an admin has paused new registrations; pass their note on to the student.
    const safe = res.status === 400 || res.status === 409 || (res.status === 503 && data.registrationsPaused === true);
    throw new BridgeError(safe && data.message ? data.message : "Something went wrong on our end and your registration didn't go through. Please try again in a moment.", safe ? res.status : 502);
  }
  return data as CreatedAccount;
}

export type AccommodationStatus = "not_requested" | "awaiting_payment" | "pending" | "waitlisted" | "allotted" | "cancelled";
export type PaymentInfo = { method: string; transactionId: string; orderId: string; amount: number | null; paidAt: string | null; receipt: string };
export type Accommodation = { requested: boolean; status: AccommodationStatus; location: string; cancelReason?: string };
export type RoomCount = { cap: number; reserved: number };
export type AccommodationCapacity = { male: RoomCount; female: RoomCount };
export type PaymentsState = { paused: boolean; message: string };
export type RegistrationsState = { paused: boolean; message: string };
export type AccommodationRequestsState = { closed: boolean; message: string };

export type Participant = {
  _id: string; fullName: string; email: string; mobile: string; whatsapp?: string;
  gender?: string; college: string; degree?: string; branch?: string;
  teamName?: string; teamNameKey?: string; participationType: string; createdAt: string; events: string[];
  registrationId?: string; paymentStatus?: string;
  emailStatus?: string;
  accommodation?: Accommodation;
  collegeId?: { type: string } | null;
  payment?: PaymentInfo;
  // extra room bought for ₹650 + charges (Jan 2027)
  extraRoom?: { status: "created" | "paid" | "declined"; amount?: number | null; paymentId?: string; paidAt?: string | null; receipt?: string; declinedAt?: string | null } | null;
  eventTeams?: { eventId: string; teamName: string; teamKey?: string; teamSize?: number; role?: string; status?: string }[];
  eventAnswers?: { eventId: string; answers: { question: string; answer: string }[]; submittedAt?: string }[];
};

async function participantRequest(path = "", method = "GET") {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  const response = await fetch(`${MAIN_PORTAL_API}/external/participants${path}`, {
    method, headers: { "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
  });
  if (!response.ok) {
    const status = response.status === 404 ? 404 : 502;
    throw new BridgeError(status === 404 ? "Participant not found." : "The participant service is unavailable.", status);
  }
  return response;
}

export async function getParticipants(): Promise<{
  participants: Participant[]; events: Record<string, string>;
  eventRules?: Record<string, { min: number; max: number; active?: boolean; seats?: number; seatMode?: "students" | "entries" }>;
  accommodationCapacity?: AccommodationCapacity;
  payments?: PaymentsState;
  registrations?: RegistrationsState;
  accommodationRequests?: AccommodationRequestsState;
  blockedContacts?: string[];
}> {
  const response = await participantRequest();
  return response.json();
}

export async function deleteParticipant(id: string) {
  await participantRequest(`/${encodeURIComponent(id)}`, "DELETE");
}

// Updates a participant's accommodation on the main site, which enforces the rules
// (payment confirmed, no school students, capacity limits) and returns a readable reason.
export async function updateAccommodation(id: string, status: "pending" | "waitlisted" | "allotted" | "cancelled", location: string, reason = ""): Promise<Accommodation> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/participants/${encodeURIComponent(id)}/accommodation`, {
      method: "PATCH", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify({ status, location, reason }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 403, 404, 409].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not update accommodation.", safe ? response.status : 502);
  }
  return data.accommodation;
}

export async function confirmRazorpayPayment(id: string): Promise<{ transactionId: string; orderId: string }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/participants/${encodeURIComponent(id)}/confirm-razorpay`, {
      method: "POST", headers: { "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 403, 404, 409, 502].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not confirm the payment.", safe ? response.status : 502);
  }
  return { transactionId: data.participant?.razorpayPaymentId || "", orderId: data.participant?.razorpayOrderId || "" };
}

export async function confirmRoomPayment(id: string): Promise<{ paymentId: string; receipt: string }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/participants/${encodeURIComponent(id)}/confirm-room-payment`, {
      method: "POST", headers: { "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 403, 404, 409, 502, 503].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not confirm the room payment.", safe ? response.status : 502);
  }
  return { paymentId: data.paymentId || "", receipt: data.receipt || "" };
}

export type EmailJob = { id: string; subject: string; total: number; sent: number; failed: number; failedEmails: string[]; errors?: string[]; status: "sending" | "done" | "failed"; startedAt: string; finishedAt: string | null };

async function emailRequest(path: string, init: RequestInit = {}) {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/broadcast${path}`, {
      ...init, headers: { "Content-Type": "application/json", "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The email service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404, 409].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "The email service is unavailable.", safe ? response.status : 502);
  }
  return data.job as EmailJob;
}

export type EmailLogRow = { messageId: string; email: string; subject: string; sentAt: string; status: string; reason: string; events: { event: string; date: string }[] };
// Brevo delivery log for the past few days (one row per email), fetched through the main site.
export async function getEmailLog(days: number, email: string): Promise<{ days: number; rows: EmailLogRow[] }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The email service is unavailable.", 503);
  const query = new URLSearchParams({ days: String(days), ...(email && { email }) });
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/email-log?${query}`, {
      headers: { "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The email service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) throw new BridgeError(data.message || "Could not load the email log.", response.status === 503 ? 503 : 502);
  return data;
}

// Sets an event's seat limit on the main site (students; 0 = no limit).
export async function setEventSeats(eventId: string, seats: number, seatMode?: "students" | "entries"): Promise<{ eventId: string; seats: number; seatMode?: "students" | "entries"; taken: number }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/event-seats`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify({ eventId, seats, ...(seatMode && { seatMode }) }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not update the seats.", safe ? response.status : 502);
  }
  return data;
}

// Admin team-making for events: add solo entrants to a team, or take someone out of their team.
export async function eventTeamRequest(eventId: string, path: "" | "/remove", body: unknown): Promise<any> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/events/${encodeURIComponent(eventId)}/teams${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404, 409].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not update the team.", safe ? response.status : 502);
  }
  return data;
}

// Starts sending an email to the chosen participants; the main site sends in the background.
// Placeholders like {name} or {events} are filled in per participant by the main site.
export type EmailAttachment = { name: string; url: string };
export const startEmail = (ids: string[], subject: string, message: string, signName = "", signRole = "", attachments: EmailAttachment[] = []) =>
  emailRequest("", { method: "POST", body: JSON.stringify({ ids, subject, message, signName, signRole, attachments }) });

// The email exactly as one participant would receive it (placeholders filled in).
export async function previewEmail(body: unknown): Promise<{ to: string; subject: string; html: string }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The email service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/broadcast/preview`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The email service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not prepare the preview.", safe ? response.status : 502);
  }
  return data;
}

// Uploads a file to attach to an email; the email carries a download link to it.
export async function uploadEmailAttachment(file: File): Promise<EmailAttachment> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The email service is unavailable.", 503);
  const form = new FormData();
  form.append("file", file, file.name);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/uploads`, {
      method: "POST", headers: { "x-bridge-secret": secret }, body: form, cache: "no-store", signal: AbortSignal.timeout(120000)
    });
  } catch {
    throw new BridgeError("The file could not be uploaded. Try again.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = response.status === 400;
    throw new BridgeError(safe && data.message ? data.message : "The file could not be uploaded. Try again.", safe ? 400 : 502);
  }
  return data as EmailAttachment;
}
export const getEmailJob = (id: string) => emailRequest(`/${encodeURIComponent(id)}`);

// Pauses or resumes new registrations (account sign-ups) on the main site.
export async function setRegistrations(state: { paused: boolean; message?: string }): Promise<RegistrationsState> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/registrations-state`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(state), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = response.status === 400;
    throw new BridgeError(safe && data.message ? data.message : "Could not update registrations.", safe ? 400 : 502);
  }
  return data.registrations;
}

// Corrects a participant's email; the main site sends a new welcome email with a fresh temporary password.
export async function changeParticipantEmail(id: string, email: string): Promise<{ email: string; emailSent: boolean }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/participants/${encodeURIComponent(id)}/email`, {
      method: "PATCH", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify({ email }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404, 409].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not change the email.", safe ? response.status : 502);
  }
  return data;
}

// Replaces the list of emails / mobile numbers that may not register.
export async function setBlockedContacts(contacts: string[]): Promise<string[]> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/blocked-contacts`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify({ contacts }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) throw new BridgeError("Could not update the blocked list.", 502);
  return data.blockedContacts || [];
}

// Closes or reopens new accommodation requests on the main site (students who already asked keep their place).
export async function setAccommodationRequests(state: { closed: boolean; message?: string }): Promise<AccommodationRequestsState> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/accommodation-requests`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(state), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = response.status === 400;
    throw new BridgeError(safe && data.message ? data.message : "Could not update accommodation requests.", safe ? 400 : 502);
  }
  return data.accommodationRequests;
}

// Pauses or resumes new payments on the main site (in-progress payments can still be confirmed).
export async function setPayments(state: { paused: boolean; message?: string }): Promise<PaymentsState> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/payments`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(state), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = response.status === 400;
    throw new BridgeError(safe && data.message ? data.message : "Could not update payments.", safe ? 400 : 502);
  }
  return data.payments;
}

// Sets the separate male and female room limits on the main site.
export async function setAccommodationCapacity(caps: { male?: number; female?: number }): Promise<AccommodationCapacity> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/accommodation-capacity`, {
      method: "PUT", headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      body: JSON.stringify(caps), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 409].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not save the room limits.", safe ? response.status : 502);
  }
  return data.accommodationCapacity;
}

// Streams a participant's College ID Card from the main site's private storage.
export async function fetchCollegeId(id: string): Promise<Response> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/participants/${encodeURIComponent(id)}/college-id?inline=1`, {
      headers: { "x-bridge-secret": secret }, cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  if (!response.ok) throw new BridgeError(response.status === 404 ? "No College ID Card uploaded yet." : "Could not load the College ID Card.", response.status === 404 ? 404 : 502);
  return response;
}

// Announcements shown on the main site (same records as the main admin's Announcements tab).
export type Announcement = {
  _id: string; title: string; description: string; category: string; publishDate: string;
  pinned: boolean; linkLabel?: string; linkUrl?: string; createdAt?: string;
};
export async function announcementRequest(method: "GET" | "POST" | "PUT" | "DELETE", id = "", body?: unknown): Promise<any> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/announcements${id ? `/${encodeURIComponent(id)}` : ""}`, {
      method, headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      ...(body !== undefined && { body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = [400, 404].includes(response.status);
    throw new BridgeError(safe && data.message ? data.message : "Could not update announcements.", safe ? response.status : 502);
  }
  return data;
}

// Nearby places to stay and eat, shown on the main site's "Stay & Food" page.
export type NearbyPlace = { kind: "stay" | "food"; name: string; address: string; distance: string; price: string; details: string; phone: string; link: string };
export type Nearby = { title: string; intro: string; items: NearbyPlace[] };
export async function nearbyRequest(method: "GET" | "PUT", body?: Nearby): Promise<{ nearby: Nearby; saved: boolean }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/nearby`, {
      method, headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      ...(body !== undefined && { body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(75000)
    });
  } catch {
    throw new BridgeError("The participant service is unavailable.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) {
    const safe = response.status === 400;
    throw new BridgeError(safe && data.message ? data.message : "Could not update the nearby places.", safe ? 400 : 502);
  }
  return data;
}

// ---------- Registration admin accounts (stored on the main site, passwords hashed there) ----------
export type AdminUser = { id: string; email: string; name: string; role: "oc" | "hospitality" | "event" | "tech"; eventId: string; active: boolean; lastLoginAt: string | null; createdAt: string };
async function adminUserRequest(method: string, path = "", body?: unknown): Promise<any> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The account service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/admin-users${path}`, {
      method, headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      ...(body !== undefined && { body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(60000)
    });
  } catch {
    throw new BridgeError("Couldn't reach the main Genvision server. Try again in a minute.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) throw new BridgeError(data.message || "The account request failed.", response.status === 401 && path !== "/login" ? 502 : response.status);
  return data;
}
export async function loginAdminUser(email: string, password: string): Promise<AdminUser | null> {
  try { return (await adminUserRequest("POST", "/login", { email, password })).user; }
  catch (e) { if (e instanceof BridgeError && e.status === 401) return null; throw e; }
}
export async function checkAdminUser(id: string): Promise<AdminUser | null> {
  try { return (await adminUserRequest("GET", `/${encodeURIComponent(id)}/check`)).user; }
  catch (e) { if (e instanceof BridgeError && e.status === 404) return null; throw e; }
}
export const listAdminUsers = async (): Promise<AdminUser[]> => (await adminUserRequest("GET")).users;
export const createAdminUser = async (body: unknown): Promise<AdminUser> => (await adminUserRequest("POST", "", body)).user;
export const updateAdminUser = async (id: string, body: unknown): Promise<AdminUser> => (await adminUserRequest("PATCH", `/${encodeURIComponent(id)}`, body)).user;
export const deleteAdminUser = async (id: string): Promise<void> => { await adminUserRequest("DELETE", `/${encodeURIComponent(id)}`); };

// ---------- Event-day check-in ----------
export type Attendance = { participantId: string; by: string; at: string };
export async function attendanceRequest(method: "GET" | "PUT", eventId: string, body?: unknown): Promise<{ present: Attendance[] }> {
  const secret = process.env.REGISTRATION_BRIDGE_SECRET;
  if (!secret) throw new BridgeError("The participant service is unavailable.", 503);
  let response: Response;
  try {
    response = await fetch(`${MAIN_PORTAL_API}/external/attendance${method === "GET" ? `?eventId=${encodeURIComponent(eventId)}` : ""}`, {
      method, headers: { "Content-Type": "application/json", "x-bridge-secret": secret },
      ...(body !== undefined && { body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(60000)
    });
  } catch {
    throw new BridgeError("Couldn't reach the main Genvision server. Try again in a minute.", 502);
  }
  const data = await response.json().catch(() => ({} as any));
  if (!response.ok) throw new BridgeError(data.message || "Check-in failed.", response.status === 401 ? 502 : response.status);
  return data;
}
