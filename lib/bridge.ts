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
    const safe = res.status === 400 || res.status === 409;
    throw new BridgeError(safe && data.message ? data.message : "Something went wrong on our end and your registration didn't go through. Please try again in a moment.", safe ? res.status : 502);
  }
  return data as CreatedAccount;
}

export type Participant = {
  _id: string; fullName: string; email: string; mobile: string; whatsapp?: string;
  gender?: string; college: string; degree?: string; branch?: string;
  teamName?: string; teamNameKey?: string; participationType: string; createdAt: string; events: string[];
  registrationId?: string; paymentStatus?: string;
  eventTeams?: { eventId: string; teamName: string; teamKey?: string; teamSize?: number; role?: string; status?: string }[];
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
  eventRules?: Record<string, { min: number; max: number; active?: boolean }>;
}> {
  const response = await participantRequest();
  return response.json();
}

export async function deleteParticipant(id: string) {
  await participantRequest(`/${encodeURIComponent(id)}`, "DELETE");
}
