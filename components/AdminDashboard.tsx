"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Participant, AccommodationStatus, AccommodationCapacity, PaymentsState, RegistrationsState, AccommodationRequestsState, EmailJob, EmailLogRow, EmailAttachment, Announcement, Nearby, NearbyPlace } from "@/lib/bridge";
import { MAIN_SITE, PUBLIC_SITE } from "@/lib/site";

type EventRule = { min: number; max: number; active?: boolean; seats?: number; seatMode?: "students" | "entries" };
type Analytics = {
  gender: { name: string; value: number }[];
  degree: { name: string; value: number }[];
  branches: { name: string; value: number }[];
  registrationsByDay: { date: string; value: number }[];
};
type Section = "overview" | "participants" | "accommodation" | "email" | "announcements" | "nearby" | "events" | "analytics" | "users";
type Role = "oc" | "hospitality" | "event" | "tech";
type Me = { email: string; name?: string; role: Role; eventId?: string; sections: Section[] };
const ROLE_NAME: Record<Role, string> = { oc: "OC", hospitality: "Hospitality", event: "Event", tech: "Tech" };
type Capacity = AccommodationCapacity | null;

const paid = (p: Participant) => p.paymentStatus === "paid";
// Started a Razorpay checkout (order created) but the site never received the success callback.
const pendingPay = (p: Participant) => p.paymentStatus === "created" && !!p.payment?.orderId;
const paymentLabel = (p: Participant) =>
  ({ paid: "Paid", created: "Pending", failed: "Failed" } as Record<string, string>)[p.paymentStatus || ""] || "Unpaid";
const methodLabel = (p: Participant) => ({ razorpay: "Razorpay", cash: "Cash" } as Record<string, string>)[p.payment?.method || ""] || "";
const accStatus = (p: Participant): AccommodationStatus => p.accommodation?.status || "not_requested";
const wantsRoom = (p: Participant) => !!p.accommodation?.requested || accStatus(p) !== "not_requested";
const accLabel = (s: AccommodationStatus) => ({ not_requested: "Not requested", awaiting_payment: "Awaiting payment", pending: "Pending", waitlisted: "Waitlisted", allotted: "Allotted", cancelled: "Cancelled" })[s];
const accBadge = (s: AccommodationStatus) => s === "allotted" ? "ok" : s === "cancelled" ? "muted" : s === "waitlisted" ? "neutral" : "";
const isSchool = (p: Participant) => /^(class|std\.?|grade)?\s*1[12](th)?$/i.test(String(p.degree || "").trim());
const idCardUrl = (p: Participant) => `/api/registrations/${encodeURIComponent(p._id)}/college-id`;
const day = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
// Registration time in India time, e.g. "2:05 pm".
const clock = (value: string) => new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
// Accepted event team of a participant (join requests stay "pending" until the team creator accepts).
const teamFor = (p: Participant, eventId: string) => p.eventTeams?.find(t => t.eventId === eventId && t.status !== "pending");
const answersFor = (p: Participant, eventId: string) => p.eventAnswers?.find(a => a.eventId === eventId);
const requestFor = (p: Participant, eventId: string) => p.eventTeams?.find(t => t.eventId === eventId && t.status === "pending");

function Bars({ title, rows, empty = "No registrations yet." }: { title: string; rows: { name: string; value: number }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return <section className="registration-admin-entry">
    <h3>{title}</h3>
    {!rows.length && <p className="ra-muted">{empty}</p>}
    {rows.map(row => <div className="registration-admin-college" key={row.name}>
      <span>{row.name}</span><strong>{row.value}</strong>
      <meter aria-label={row.name} min={0} max={max} value={row.value} />
    </div>)}
  </section>;
}

export default function AdminDashboard() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [events, setEvents] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<Record<string, EventRule>>({});
  // Admin team-making: selected solo entrants and the team name typed, per event.
  const [teamPick, setTeamPick] = useState<Record<string, string[]>>({});
  const [teamNameDraft, setTeamNameDraft] = useState<Record<string, string>>({});
  const [seatDraft, setSeatDraft] = useState<Record<string, string>>({});
  const [modeDraft, setModeDraft] = useState<Record<string, "students" | "entries">>({});
  const [payNotes, setPayNotes] = useState<Record<string, { text: string; ok: boolean }>>({});
  // Event page: search box and event-day check-in (participant IDs marked present), per event
  const [evQuery, setEvQuery] = useState<Record<string, string>>({});
  const [evTab, setEvTab] = useState<Record<string, "students" | "attendance" | "teams" | "prefs">>({});
  const [prefsShow, setPrefsShow] = useState<Record<string, "all" | "ranked" | "missing">>({});
  const [idsDraft, setIdsDraft] = useState<Record<string, string>>({});
  const [idsNote, setIdsNote] = useState<Record<string, string>>({});
  const [pickCollege, setPickCollege] = useState<Record<string, string>>({});
  const [arrived, setArrived] = useState<Record<string, "all" | "waiting" | "present">>({});
  const [accView, setAccView] = useState<"board" | "table" | null>(null); // Hospitality starts on the board, Tech on the table
  const [present, setPresent] = useState<Record<string, Record<string, boolean>>>({});
  const [capacity, setCapacity] = useState<Capacity>(null);
  // Accommodation controls
  const [accFilter, setAccFilter] = useState<"requested" | "awaiting_payment" | "pending" | "waitlisted" | "allotted" | "cancelled" | "room_paid" | "room_to_pay" | "room_declined" | "room_started">("requested");
  const [accQuery, setAccQuery] = useState("");
  const [rooms, setRooms] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [capDraft, setCapDraft] = useState<{ male: string; female: string } | null>(null);
  const [payments, setPaymentsState] = useState<PaymentsState | null>(null);
  const [pauseNote, setPauseNote] = useState<string | null>(null);
  const [registrations, setRegistrationsState] = useState<RegistrationsState | null>(null);
  const [regNote, setRegNote] = useState<string | null>(null);
  const [accRequests, setAccRequests] = useState<AccommodationRequestsState | null>(null);
  const [accNote, setAccNote] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [blockedText, setBlockedText] = useState<string | null>(null);
  // Email centre
  const [mailEvents, setMailEvents] = useState<string[]>([]);
  const [mailNoEvents, setMailNoEvents] = useState(false);
  const [mailAcc, setMailAcc] = useState<"all" | "requested" | AccommodationStatus>("all");
  const [mailPay, setMailPay] = useState<"all" | "paid" | "unpaid">("all");
  const [mailGender, setMailGender] = useState("all");
  // "Only these people": a pasted list of emails (or the ones an earlier email could not reach) replaces the filters.
  const [mailOnlyText, setMailOnlyText] = useState("");
  const [lastMail, setLastMail] = useState<{ subject: string; body: string; files: typeof mailFiles } | null>(null);
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [sign, setSign] = useSignature();
  const [mailFiles, setMailFiles] = useState<EmailAttachment[]>([]);
  const mailBodyRef = useRef<HTMLTextAreaElement>(null);
  const [mailJob, setMailJob] = useState<EmailJob | null>(null);
  const [section, setSection] = useState<Section>("overview");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [analyticsMessage, setAnalyticsMessage] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  // Participants table controls
  const [query, setQuery] = useState("");
  const [payment, setPayment] = useState<"all" | "paid" | "pending" | "unpaid">("all");
  const [degree, setDegree] = useState("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "name" | "college">("newest");
  const [open, setOpen] = useState<string | null>(null);
  const [inEvent, setInEvent] = useState("all");

  async function loadAnalytics() {
    setAnalyticsMessage("");
    try {
      const response = await fetch("/api/analytics");
      if (!response.ok) throw new Error();
      setAnalytics(await response.json());
    } catch {
      setAnalyticsMessage("Could not load analytics. Try again.");
    }
  }

  async function load() {
    setBusy(true);
    try {
      const response = await fetch("/api/registrations");
      if (response.status === 401) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);
      const who = await fetch("/api/auth/me").then(r => r.ok ? r.json() : null).catch(() => null);
      if (who?.role) {
        setMe(who);
        setSection(current => who.sections.includes(current) ? current : who.sections[0]);
      }
      if (!response.ok) throw new Error("Could not load registrations.");
      const result = await response.json();
      setParticipants(result.participants || []);
      setEvents(result.events || {});
      setRules(result.eventRules || {});
      setCapacity(result.accommodationCapacity || null);
      setPaymentsState(result.payments || null);
      setRegistrationsState(result.registrations || null);
      setAccRequests(result.accommodationRequests || null);
      setBlocked(Array.isArray(result.blockedContacts) ? result.blockedContacts : null);
      setLoadedAt(new Date());
    } catch (error) {
      setSignedIn(previous => previous ?? false);
      setMessage(error instanceof Error ? error.message : "Could not load registrations.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials)
      });
      if (!response.ok) throw new Error("Sign-in failed. Check your email and password.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      setSignedIn(false);
      setMe(null);
      setParticipants([]);
      setEvents({});
      setAnalytics(null);
      setMessage("");
    } catch {
      setMessage("Could not sign out. Try again.");
    }
  }

  async function remove(person: Participant) {
    if (!window.confirm(`Delete ${person.fullName} (${person.registrationId || person.email}) from both sites? This cannot be undone.`)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/registrations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: person._id })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setMessage(result.error || "Could not delete registration.");
      } else {
        setMessage(`${person.fullName} was deleted.`);
        setOpen(null);
      }
      await load();
    } catch {
      setMessage("Could not verify deletion. Refresh the participant list before retrying.");
    } finally {
      setBusy(false);
    }
  }

  async function changeEmail(person: Participant) {
    const next = window.prompt(`New email for ${person.fullName} (${person.registrationId || ""}).\nCurrent: ${person.email}\n\nThey will get the welcome email again at the new address with a NEW temporary password (the old password stops working).`, person.email);
    if (next === null) return;
    const email = next.trim();
    if (!email || email.toLowerCase() === String(person.email).toLowerCase()) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/registrations/${person._id}/change-email`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not change the email."); return; }
      setMessage(result.emailSent
        ? `${person.fullName}: email changed to ${result.email} and the welcome email (new temporary password) was sent.`
        : `${person.fullName}: email changed to ${result.email}, but the welcome email could not be sent. Check the email log.`);
      await load();
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }

  async function loadAttendance(eventId: string) {
    try {
      const response = await fetch(`/api/registrations/attendance?eventId=${encodeURIComponent(eventId)}`);
      if (!response.ok) return;
      const result = await response.json();
      setPresent(all => ({ ...all, [eventId]: Object.fromEntries((result.present || []).map((x: { participantId: string }) => [x.participantId, true])) }));
    } catch { /* check-in just stays unknown */ }
  }
  async function markPresent(eventId: string, ids: string[], value: boolean) {
    if (!ids.length) return;
    // show it at once; put it back if the server says no
    const before = present[eventId] || {};
    setPresent(all => ({ ...all, [eventId]: { ...before, ...Object.fromEntries(ids.map(id => [id, value])) } }));
    try {
      const response = await fetch("/api/registrations/attendance", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, participantIds: ids, present: value }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setPresent(all => ({ ...all, [eventId]: before })); setMessage(result.error || "Could not update check-in."); return; }
      setPresent(all => ({ ...all, [eventId]: Object.fromEntries((result.present || []).map((x: { participantId: string }) => [x.participantId, true])) }));
    } catch { setPresent(all => ({ ...all, [eventId]: before })); setMessage("Could not reach the server. Check-in not saved."); }
  }
  async function copyContacts(eventId: string) {
    const { teams, solo } = eventSummary(eventId);
    const lines = [...teams.flatMap(t => t.members.map(p => `${p.fullName}, ${p.mobile || "-"}, ${t.name}`)), ...solo.map(p => `${p.fullName}, ${p.mobile || "-"}`)];
    try { await navigator.clipboard.writeText(lines.join("\n")); setMessage(`Copied ${lines.length} names and phone numbers for ${events[eventId]?.trim()}. Paste them anywhere, e.g. to make a WhatsApp group.`); }
    catch { setMessage("Your browser blocked copying. Use Export Excel instead."); }
  }
  useEffect(() => { if (section === "events") Object.keys(events).forEach(id => void loadAttendance(id)); }, [section, events]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveSeats(eventId: string) {
    const raw = (seatDraft[eventId] ?? "").trim();
    const seats = raw === "" ? 0 : Number(raw);
    if (!Number.isInteger(seats) || seats < 0) { setMessage("Enter a whole number of seats (0 for no limit)."); return; }
    const seatMode = modeDraft[eventId] ?? (rules[eventId]?.seatMode || "students");
    const taken = seatsUsed(eventId, seatMode);
    const unit = seatMode === "entries" ? "entries (teams and solo participants)" : "students";
    if (seats && seats < taken && !window.confirm(`${taken} ${unit} are already registered for ${events[eventId]}. Set the limit to ${seats}? Nobody is removed; new registrations just stop.`)) return;
    setSaving(`seats-${eventId}`);
    setMessage("");
    try {
      const response = await fetch("/api/registrations/event-seats", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, seats, seatMode })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update the seats."); return; }
      setRules(r => ({ ...r, [eventId]: { ...r[eventId], seats: result.seats, seatMode: result.seatMode || seatMode } }));
      setSeatDraft(d => { const next = { ...d }; delete next[eventId]; return next; });
      setModeDraft(d => { const next = { ...d }; delete next[eventId]; return next; });
      setMessage(result.seats ? `${events[eventId]}: ${result.seats} seats (${result.taken} taken).` : `${events[eventId]}: no seat limit.`);
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function makeTeam(eventId: string) {
    const ids = teamPick[eventId] || [];
    const teamName = (teamNameDraft[eventId] || "").trim();
    if (!ids.length || !teamName) return;
    const existing = eventSummary(eventId).teams.find(t => t.name.trim().toLowerCase() === teamName.toLowerCase());
    const who = participants.filter(p => ids.includes(p._id)).map(p => p.fullName).join(", ");
    if (!window.confirm(existing ? `Add ${who} to team "${existing.name}" for ${events[eventId]}?` : `Make team "${teamName}" for ${events[eventId]} with ${who}?`)) return;
    setSaving(`team-${eventId}`);
    setMessage("");
    try {
      const response = await fetch("/api/registrations/event-teams", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, action: "add", teamName, participantIds: ids })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not make the team."); return; }
      setMessage(`${result.team?.created ? "Team created" : "Added to team"}: "${result.team?.name}" now has ${result.team?.members} members.`);
      setTeamPick(t => ({ ...t, [eventId]: [] }));
      setTeamNameDraft(t => ({ ...t, [eventId]: "" }));
      await load();
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function removeFromTeam(eventId: string, person: Participant, teamName: string) {
    if (!window.confirm(`Remove ${person.fullName} from team "${teamName}"? They stay registered for ${events[eventId]} as a solo entrant.`)) return;
    setSaving(`team-${eventId}`);
    setMessage("");
    try {
      const response = await fetch("/api/registrations/event-teams", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, action: "remove", participantId: person._id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not remove from the team."); return; }
      setMessage(`${person.fullName} removed from "${teamName}".`);
      await load();
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function confirmPayment(person: Participant) {
    // The result is shown right under that participant's Confirm payment button, not at the top of the page.
    const note = (text: string, ok = false) => setPayNotes(n => ({ ...n, [person._id]: { text, ok } }));
    setSaving(person._id);
    note("Checking Razorpay…", true);
    try {
      const response = await fetch(`/api/registrations/${encodeURIComponent(person._id)}/confirm-payment`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { note(result.error || "Could not confirm the payment."); return; }
      note(`Payment confirmed${result.transactionId ? ` (transaction ${result.transactionId})` : ""}.`, true);
      void load();
    } catch {
      note("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function confirmRoomPayment(person: Participant) {
    // Same as Confirm payment, for the ₹663 room: the room is confirmed only if Razorpay captured the full amount.
    const note = (text: string, ok = false) => setPayNotes(n => ({ ...n, [`room-${person._id}`]: { text, ok } }));
    setSaving(`room-${person._id}`);
    note("Checking Razorpay…", true);
    try {
      const response = await fetch(`/api/registrations/${encodeURIComponent(person._id)}/confirm-room-payment`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { note(result.error || "Could not confirm the room payment."); return; }
      note(`Room payment confirmed${result.paymentId ? ` (transaction ${result.paymentId})` : ""}.`, true);
      void load();
    } catch {
      note("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function setAccommodation(person: Participant, status: "pending" | "waitlisted" | "allotted" | "cancelled") {
    const location = (rooms[person._id] ?? person.accommodation?.location ?? "").trim();
    if (status === "allotted" && !location) { setMessage(`Enter the hostel and room for ${person.fullName} before allotting.`); return; }
    let reason = "";
    if (status === "cancelled") {
      const answer = window.prompt(`Cancel accommodation for ${person.fullName}? Their room will be freed.\n\nReason shown to the student (optional):`, "");
      if (answer === null) return;
      reason = answer.trim().slice(0, 300);
    }
    if (person.accommodation?.status === "allotted" && (status === "pending" || status === "waitlisted")
      && !window.confirm(`Move ${person.fullName} to ${status === "pending" ? "Pending" : "Waitlisted"}? Their room${person.accommodation.location ? ` (${person.accommodation.location})` : ""} will be freed.`)) return;
    if (person.accommodation?.status === "pending" && status === "waitlisted"
      && !window.confirm(`Move ${person.fullName} from Pending to Waitlisted?`)) return;
    setSaving(person._id);
    setMessage("");
    try {
      const response = await fetch(`/api/registrations/${encodeURIComponent(person._id)}/accommodation`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, location, reason })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update accommodation."); return; }
      setParticipants(list => list.map(p => p._id === person._id ? { ...p, accommodation: result.accommodation } : p));
      setRooms(r => { const next = { ...r }; delete next[person._id]; return next; });
      setMessage(`${person.fullName}: accommodation ${accLabel(result.accommodation.status).toLowerCase()}${result.accommodation.location ? ` (${result.accommodation.location})` : ""}.`);
      void load();
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function toggleAccommodationRequests(closed: boolean) {
    const note = (accNote ?? accRequests?.message ?? "").trim();
    if (closed && !accRequests?.closed && !window.confirm("Close accommodation requests? Students will no longer be able to ask for a room (not even for the waitlist). Students who already asked keep their place: Pending and Waitlisted stay as they are, and unpaid requests are still checked when they pay.")) return;
    if (!closed && !window.confirm("Reopen accommodation requests? Students will be able to ask for a room again right away (and join the waitlist if rooms are full).")) return;
    setSaving("accRequests");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/accommodation-requests", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ closed, message: note })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update accommodation requests."); return; }
      setAccRequests(result.accommodationRequests);
      setAccNote(null);
      setMessage(closed ? "Accommodation requests are closed." : "Accommodation requests are open again.");
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function saveBlocked() {
    const contacts = (blockedText ?? (blocked || []).join("\n")).split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
    setSaving("blocked");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/blocked", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contacts }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update the blocked list."); return; }
      setBlocked(result.blockedContacts);
      setBlockedText(null);
      setMessage(`Blocked list saved (${result.blockedContacts.length}).`);
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function toggleRegistrations(paused: boolean) {
    const note = (regNote ?? registrations?.message ?? "").trim();
    if (paused && !registrations?.paused && !window.confirm("Pause registrations? New students won't be able to create an account until you resume. Students who already registered can still log in, pay and sign up for events.")) return;
    if (!paused && !window.confirm("Resume registrations? New students will be able to register again right away.")) return;
    setSaving("registrations");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/signups", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused, message: note })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update registrations."); return; }
      setRegistrationsState(result.registrations);
      setRegNote(null);
      setMessage(paused ? "Registrations are paused." : "Registrations are open again.");
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function togglePayments(paused: boolean) {
    const note = (pauseNote ?? payments?.message ?? "").trim();
    if (paused && !payments?.paused && !window.confirm("Pause payments? Participants won't be able to start a new payment until you resume them. Payments already in progress will still be confirmed.")) return;
    if (!paused && !window.confirm("Resume payments? Participants will be able to pay again right away.")) return;
    setSaving("payments");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/payments", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused, message: note })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not update payments."); return; }
      setPaymentsState(result.payments);
      setPauseNote(null);
      setMessage(paused ? "Payments are paused." : "Payments are open again.");
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  async function sendEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subject = mailSubject.trim(), body = mailBody.trim();
    if (!recipients.length || !subject || !body) return;
    if (!window.confirm(`Send "${subject}" to ${recipients.length} ${recipients.length === 1 ? "participant" : "participants"}? Each person gets their own copy. This can't be undone.`)) return;
    setSaving("email");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: recipients.map(p => p._id), subject, message: body, signName: sign.name, signRole: sign.role, attachments: mailFiles })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not send the email."); return; }
      setMailJob(result.job);
    } catch {
      setMessage("Could not reach the server. Check the job status before sending again.");
    } finally {
      setSaving(null);
    }
  }

  useEffect(() => {
    if (!mailJob || mailJob.status !== "sending") return;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/registrations/email?job=${encodeURIComponent(mailJob.id)}`);
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
          setMailJob(result.job);
          if (result.job.status !== "sending") { setLastMail({ subject: mailSubject, body: mailBody, files: mailFiles }); setMailSubject(""); setMailBody(""); setMailFiles([]); }
        } else setMailJob({ ...mailJob, status: "failed" });
      } catch { /* try again on the next tick */ setMailJob({ ...mailJob }); }
    }, 2000);
    return () => clearTimeout(timer);
  }, [mailJob]);

  async function saveCapacity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!capDraft) return;
    const male = Number(capDraft.male), female = Number(capDraft.female);
    if (![male, female].every(n => Number.isInteger(n) && n >= 0)) { setMessage("Enter whole numbers for the male and female room limits."); return; }
    setSaving("capacity");
    setMessage("");
    try {
      const response = await fetch("/api/registrations/capacity", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ male, female })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error || "Could not save the room limits."); return; }
      setCapacity(result.accommodationCapacity);
      setCapDraft(null);
      setMessage(`Room limits saved: ${male} male, ${female} female.`);
    } catch {
      setMessage("Could not reach the server. Refresh before retrying.");
    } finally {
      setSaving(null);
    }
  }

  // ---- Derived data ----
  const eventIds = Object.keys(events);
  const paidCount = participants.filter(paid).length;
  const signups = participants.reduce((sum, p) => sum + (p.events?.length || 0), 0);
  const colleges = useMemo(() => {
    const map = new Map<string, { name: string; value: number }>();
    for (const p of participants) {
      const name = p.college?.trim();
      if (!name) continue;
      const entry = map.get(name.toLowerCase());
      if (entry) entry.value += 1; else map.set(name.toLowerCase(), { name, value: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [participants]);
  const degrees = useMemo(() => Array.from(new Set(participants.map(p => p.degree?.trim()).filter(Boolean) as string[])).sort(), [participants]);

  const eventSummary = (id: string) => {
    const registered = participants.filter(p => p.events?.includes(id));
    const teams = new Map<string, { name: string; size?: number; members: Participant[]; requests: Participant[] }>();
    for (const p of registered) {
      const t = teamFor(p, id);
      if (!t) continue;
      const key = t.teamKey || t.teamName.toLowerCase();
      const entry = teams.get(key) || { name: t.teamName, size: t.teamSize, members: [], requests: [] };
      entry.size ||= t.teamSize;
      entry.members.push(p);
      teams.set(key, entry);
    }
    for (const p of participants) {
      const r = requestFor(p, id);
      const entry = r && teams.get(r.teamKey || r.teamName.toLowerCase());
      if (entry) entry.requests.push(p);
    }
    const solo = registered.filter(p => !teamFor(p, id));
    return { registered, teams: Array.from(teams.values()), solo };
  };
  // Seats used: students, or (for events that count entries) each team once plus each solo participant.
  const seatsUsed = (id: string, mode = rules[id]?.seatMode) => {
    const s = eventSummary(id);
    return mode === "entries" ? s.teams.length + s.solo.length : s.registered.length;
  };

  const roomSeekers = useMemo(() => participants.filter(wantsRoom), [participants]);
  const accCount = (s: AccommodationStatus) => roomSeekers.filter(p => accStatus(p) === s).length;
  // Accommodation requests split by gender, with each gender's room limit.
  const genderOf = (p: Participant) => (p.gender || "").trim().toLowerCase();
  const otherSeekers = roomSeekers.filter(p => !["male", "female"].includes(genderOf(p)));
  const genderRows: { label: string; people: Participant[]; room?: { cap: number; reserved: number }; total?: boolean }[] = [
    { label: "Male", people: roomSeekers.filter(p => genderOf(p) === "male"), room: capacity?.male },
    { label: "Female", people: roomSeekers.filter(p => genderOf(p) === "female"), room: capacity?.female },
    ...(otherSeekers.length ? [{ label: "Other / not given", people: otherSeekers }] : []),
    { label: "Total", people: roomSeekers, total: true,
      room: capacity ? { cap: capacity.male.cap + capacity.female.cap, reserved: capacity.male.reserved + capacity.female.reserved } : undefined }
  ];
  // Paid rooms (₹663): paid, still to pay (pending, waitlisted or awaiting the registration fee), or declined
  const roomPay = (p: Participant): "paid" | "to_pay" | "declined" | "none" =>
    p.extraRoom?.status === "paid" ? "paid" : p.extraRoom?.status === "declined" ? "declined"
      : ["pending", "waitlisted", "awaiting_payment"].includes(accStatus(p)) ? "to_pay" : "none";
  const roomPayCount = useMemo(() => {
    const c = { paid: 0, to_pay: 0, to_pay_fee_first: 0, declined: 0, started: 0, amount: 0 };
    roomSeekers.forEach(p => {
      const r = roomPay(p);
      if (r === "paid") { c.paid += 1; c.amount += Number(p.extraRoom?.amount || 0); }
      if (r === "declined") c.declined += 1;
      if (p.extraRoom?.status === "created") c.started += 1;
      if (r === "to_pay") { c.to_pay += 1; if (accStatus(p) === "awaiting_payment") c.to_pay_fee_first += 1; }
    });
    return c;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomSeekers]);
  const accVisible = useMemo(() => {
    const q = accQuery.trim().toLowerCase();
    return roomSeekers
      .filter(p => accFilter === "requested" || (accFilter === "room_paid" ? roomPay(p) === "paid" : accFilter === "room_to_pay" ? roomPay(p) === "to_pay"
        : accFilter === "room_declined" ? roomPay(p) === "declined" : accFilter === "room_started" ? p.extraRoom?.status === "created" : accStatus(p) === accFilter))
      .filter(p => !q || [p.fullName, p.registrationId, p.college, p.mobile, p.accommodation?.location].some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => {
        const order = { pending: 0, waitlisted: 1, awaiting_payment: 2, allotted: 3, cancelled: 4, not_requested: 5 };
        return order[accStatus(a)] - order[accStatus(b)] || a.fullName.localeCompare(b.fullName);
      });
  }, [roomSeekers, accFilter, accQuery]);

  // quick search on the room board: when one student is left, bring their card into view
  useEffect(() => {
    if (section !== "accommodation" || !accQuery.trim() || accVisible.length !== 1) return;
    document.getElementById(`acc-${accVisible[0]._id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [accQuery, accVisible, section]);
  const genders = useMemo(() => Array.from(new Set(participants.map(p => p.gender?.trim()).filter(Boolean) as string[])).sort(), [participants]);
  const mailOnly = useMemo(() => {
    const list = (mailOnlyText.match(/[^\s,;<>()"']+@[^\s,;<>()"']+/g) || []).map(x => x.toLowerCase());
    return list.length ? new Set(list) : null;
  }, [mailOnlyText]);
  const recipients = useMemo(() => participants.filter(p => {
    if (mailOnly) return !!p.email && mailOnly.has(p.email.toLowerCase());
    const ev = p.events || [];
    if (mailEvents.length || mailNoEvents) {
      const inEvent = mailEvents.some(id => ev.includes(id));
      if (!(inEvent || (mailNoEvents && !ev.length))) return false;
    }
    if (mailAcc === "requested" ? !wantsRoom(p) : mailAcc !== "all" && accStatus(p) !== mailAcc) return false;
    if (mailPay !== "all" && (mailPay === "paid") !== paid(p)) return false;
    if (mailGender !== "all" && p.gender?.trim() !== mailGender) return false;
    return !!p.email;
  }).sort((a, b) => a.fullName.localeCompare(b.fullName)), [participants, mailEvents, mailNoEvents, mailAcc, mailPay, mailGender, mailOnly]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = participants.filter(p =>
      (!q || [p.fullName, p.email, p.college, p.registrationId, p.mobile, p.payment?.transactionId, p.payment?.orderId].some(v => v?.toLowerCase().includes(q)))
      && (payment === "all" || (payment === "paid" ? paid(p) : payment === "pending" ? pendingPay(p) : !paid(p)))
      && (degree === "all" || p.degree?.trim() === degree)
      && (inEvent === "all" || (inEvent === "none" ? !p.events?.length : p.events?.includes(inEvent))));
    const by = {
      newest: (a: Participant, b: Participant) => +new Date(b.createdAt) - +new Date(a.createdAt),
      oldest: (a: Participant, b: Participant) => +new Date(a.createdAt) - +new Date(b.createdAt),
      name: (a: Participant, b: Participant) => a.fullName.localeCompare(b.fullName),
      college: (a: Participant, b: Participant) => (a.college || "").localeCompare(b.college || "")
    }[sort];
    return [...rows].sort(by);
  }, [participants, query, payment, degree, sort, inEvent]);

  async function exportSheet(rows: Record<string, string | number>[], sheet: string, file: string) {
    const XLSX = await import("xlsx");
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), sheet.slice(0, 31));
    XLSX.writeFile(book, file);
  }

  const exportParticipants = () => exportSheet(visible.map(p => ({
    Name: p.fullName, "Login ID": p.registrationId || "", Email: p.email, Phone: p.mobile, WhatsApp: p.whatsapp || "",
    College: p.college, Degree: p.degree || "", Branch: p.branch || "", Gender: p.gender || "", Payment: paymentLabel(p),
    "Paid via": methodLabel(p), "Transaction ID": p.payment?.transactionId || "", "Razorpay order ID": p.payment?.orderId || "",
    "Amount (₹)": paid(p) ? p.payment?.amount ?? "" : "", "Paid on": p.payment?.paidAt ? new Date(p.payment.paidAt).toLocaleString("en-IN") : "", Receipt: p.payment?.receipt || "",
    Accommodation: accLabel(accStatus(p)), Room: p.accommodation?.location || "", "College ID card": p.collegeId ? "Uploaded" : "Not uploaded",
    Events: (p.events || []).map(id => events[id] || id).join(", "), Registered: `${day(p.createdAt)}, ${clock(p.createdAt)}`
  })), "Participants", "genvision-participants.xlsx");

  const exportAccommodation = () => exportSheet(accVisible.map(p => ({
    Name: p.fullName, "Login ID": p.registrationId || "", Gender: p.gender || "", Phone: p.mobile, Email: p.email,
    College: p.college, Payment: paymentLabel(p), Status: accLabel(accStatus(p)), "Hostel / room": p.accommodation?.location || "",
    "Room ₹663": { paid: "Paid", to_pay: accStatus(p) === "awaiting_payment" ? "Not paid (registration fee first)" : "Not paid", declined: "Declined", none: "" }[roomPay(p)],
    "Room amount (₹)": p.extraRoom?.status === "paid" ? p.extraRoom.amount ?? "" : "", "Room receipt": p.extraRoom?.receipt || "",
    "Room payment ID": p.extraRoom?.status === "paid" ? p.extraRoom.paymentId || "" : "",
    "Room paid on": p.extraRoom?.paidAt ? new Date(p.extraRoom.paidAt).toLocaleString("en-IN") : ""
  })), "Accommodation", `genvision-accommodation${accFilter === "room_paid" ? "-paid-rooms" : accFilter === "room_to_pay" ? "-room-still-to-pay" : accFilter === "room_started" ? "-room-payment-started" : ""}.xlsx`);

  // Lab visit: each student's ranking is saved as the answer "Lab preferences (1 = most wanted)", like "1) Lab A | 2) Lab B".
  const LAB_PREFS_Q = "Lab preferences (1 = most wanted)";
  const labRanking = (p: Participant, id: string) => {
    const text = answersFor(p, id)?.answers.find(a => a.question === LAB_PREFS_Q)?.answer || "";
    return text ? text.split(" | ").map(x => x.replace(/^\d+\)\s*/, "").trim()).filter(Boolean) : [];
  };
  const labPrefs = (id: string) => {
    const people = eventSummary(id).registered.map(p => ({ p, rank: labRanking(p, id), at: answersFor(p, id)?.submittedAt }));
    const labs = new Map<string, { first: number; top4: number; sum: number; n: number }>();
    people.forEach(({ rank }) => rank.forEach((lab, i) => {
      const row = labs.get(lab) || { first: 0, top4: 0, sum: 0, n: 0 };
      if (i === 0) row.first += 1;
      if (i < 4) row.top4 += 1;
      row.sum += i + 1; row.n += 1;
      labs.set(lab, row);
    }));
    const demand = Array.from(labs.entries()).map(([lab, r]) => ({ lab, ...r, avg: r.n ? r.sum / r.n : 0 }))
      .sort((a, b) => b.top4 - a.top4 || b.first - a.first || a.avg - b.avg);
    return { people, demand, ranked: people.filter(x => x.rank.length).length };
  };
  const exportLabPrefs = (id: string) => {
    const { people, demand } = labPrefs(id);
    const most = Math.max(0, ...people.map(x => x.rank.length));
    const rows = people.map(({ p, rank, at }) => ({
      Name: p.fullName, "Login ID": p.registrationId || "", Email: p.email, Phone: p.mobile, College: p.college,
      Ranked: rank.length ? "Yes" : "No",
      ...Object.fromEntries(Array.from({ length: most }, (_, i) => [`Choice ${i + 1}`, rank[i] || ""])),
      "Saved on": at && rank.length ? `${day(at)}, ${clock(at)}` : ""
    }));
    const labRows = demand.map(d => ({ Lab: d.lab, "1st choice": d.first, "In top 4": d.top4, "Average rank": Number(d.avg.toFixed(1)) }));
    void exportSheet(rows, "Lab preferences", "genvision-lab-preferences.xlsx").then(() => exportSheet(labRows, "Lab demand", "genvision-lab-demand.xlsx"));
  };

  const exportEvent = (id: string) => {
    const { teams, solo } = eventSummary(id);
    // Sign-up answers (e.g. poster title, abstract) become extra columns, one per question.
    const questions = Array.from(new Set(participants.flatMap(p => answersFor(p, id)?.answers.map(a => a.question) || [])));
    const line = (p: Participant, team: string) => {
      const given = answersFor(p, id);
      return {
        Team: team, Name: p.fullName, "Login ID": p.registrationId || "", Email: p.email, Phone: p.mobile,
        College: p.college, Degree: p.degree || "", Payment: paymentLabel(p),
        ...Object.fromEntries(questions.map(q => [q, given?.answers.find(a => a.question === q)?.answer || ""])),
        ...(questions.length && { Submitted: given?.submittedAt ? `${day(given.submittedAt)}, ${clock(given.submittedAt)}` : "" })
      };
    };
    const minSize = rules[id]?.min || 1;
    const rows = [
      ...teams.flatMap(t => t.members.map(p => line(p, t.name))),
      ...solo.map(p => line(p, minSize > 1 ? "Solo (to pair)" : "Individual"))
    ];
    return exportSheet(rows, events[id] || "Event", `genvision-${(events[id] || "event").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}.xlsx`);
  };

  const ruleText = (id: string) => {
    const r = rules[id];
    if (!r || r.max <= 1) return "Individual only";
    const smallest = Math.max(2, r.min);
    return r.min > 1 ? `Teams of ${smallest === r.max ? r.max : `${smallest}–${r.max}`} · solo entries to pair` : `Individual or teams up to ${r.max}`;
  };

  // Welcome emails that failed in the last 14 days (their login details never reached the student).
  const failedEmails = participants
    .filter(p => p.emailStatus === "failed" && Date.now() - +new Date(p.createdAt) < 14 * 24 * 60 * 60 * 1000)
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));

  const allowed = (key: Section) => !me || me.sections.includes(key);
  const isTech = me?.role === "tech";
  const tabs = ([["overview", "Overview"], ["participants", `Participants (${participants.length})`], ["accommodation", `Accommodation (${roomSeekers.length})`], ["email", "Email"], ["announcements", "Announcements"], ["nearby", "Stay & Food"], ["events", me?.role === "event" ? (events[me.eventId || ""] || "Your event") : "Events"], ["analytics", "Analytics"], ["users", "Users"]] as [Section, string][])
    .filter(([key]) => (me ? me.sections.includes(key) : key !== "users"));

  return (
    <main className="registration-admin">
      <header className="registration-admin-header">
        <h1>Registration admin</h1>
        <div>
          <a href="/">Registration form</a>
          {(!me || isTech) && <a href={`${MAIN_SITE}/admin`}>Main site admin</a>}
          {signedIn && me && <span className="ra-whoami">{me.name || me.email} · {ROLE_NAME[me.role]}{me.role === "event" && me.eventId ? ` · ${events[me.eventId] || me.eventId}` : ""}</span>}
          {signedIn && <button type="button" onClick={logout} disabled={busy}>Sign out</button>}
        </div>
      </header>
      {message && <p className="registration-admin-message" role="status">{message}</p>}
      {signedIn === null && <p>Loading dashboard…</p>}
      {signedIn === false && (
        <form className="registration-admin-login" onSubmit={login}>
          <h2>Sign in</h2>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button disabled={busy}>Sign in</button>
        </form>
      )}
      {signedIn && (
        <>
          <div className="registration-admin-toolbar">
            <nav className="registration-admin-nav" aria-label="Registration administration">
              {tabs.map(([key, label]) => (
                <button type="button" key={key} aria-pressed={section === key}
                  onClick={() => { setSection(key); if (key === "analytics") void loadAnalytics(); }}>{label}</button>
              ))}
            </nav>
            <div className="ra-refresh">
              {loadedAt && <span className="ra-muted">Updated {loadedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
              <button type="button" onClick={() => { setMessage(""); void load(); if (section === "analytics") void loadAnalytics(); }} disabled={busy}>
                {busy ? "Loading…" : "Refresh"}
              </button>
            </div>
          </div>

          {failedEmails.length > 0 && allowed("email") && (
            <div className="ra-mail-alert" role="alert">
              <strong>Welcome emails are failing</strong>
              <p>{failedEmails.length} student{failedEmails.length === 1 ? "" : "s"} registered since {day(failedEmails[0].createdAt)} did not get their login details. This usually means the mail service (Brevo) is refusing emails, for example after a change in its security settings. Check the Email log in the Email tab for the error.</p>
              <p className="ra-mail-alert-list">{failedEmails.slice(0, 10).map(p => `${p.fullName} (${p.registrationId || "no ID"})`).join(", ")}{failedEmails.length > 10 ? ` and ${failedEmails.length - 10} more` : ""}</p>
              <button type="button" onClick={() => setSection("email")}>Open Email tab</button>
            </div>
          )}

          <section aria-busy={busy}>
            {section === "overview" && allowed("overview") && (
              <>
                {(() => {
                  const today = new Date().toDateString();
                  const isToday = (d?: string | null) => !!d && new Date(d).toDateString() === today;
                  return <>
                    <h3 className="ra-section-title">Today</h3>
                    <dl className="registration-admin-stats ra-today">
                      <div><dt>New registrations</dt><dd>{participants.filter(p => isToday(p.createdAt)).length}</dd></div>
                      <div><dt>Paid today</dt><dd className="ra-good">{participants.filter(p => paid(p) && isToday(p.payment?.paidAt)).length}</dd></div>
                      <div><dt>Started paying, not finished</dt><dd className="ra-warn">{participants.filter(pendingPay).length}</dd></div>
                      <div><dt>Rooms waiting</dt><dd className="ra-warn">{accCount("pending")}</dd></div>
                    </dl>
                    <h3 className="ra-section-title">So far</h3>
                  </>;
                })()}
                <dl className="registration-admin-stats">
                  <div><dt>Participants</dt><dd>{participants.length}</dd></div>
                  <div><dt>Paid</dt><dd className="ra-good">{paidCount}</dd></div>
                  <div><dt>Payment pending</dt><dd className="ra-warn">{participants.length - paidCount}</dd></div>
                  <div><dt>Event sign-ups</dt><dd>{signups}</dd></div>
                  <div><dt>Colleges</dt><dd>{colleges.length}</dd></div>
                  <div><dt>Rooms allotted</dt><dd>{accCount("allotted")}{capacity ? <small className="ra-muted"> / {capacity.male.cap + capacity.female.cap}</small> : null}</dd></div>
                </dl>

                {(registrations || blocked || payments) && <details className="registration-admin-entry ra-controls">
                <summary>Controls: pause registrations or payments, blocked list</summary>
                <p className="ra-tip">These change what every student sees. Use them only when the team has agreed.</p>
                {registrations && <section className="registration-admin-entry">
                  <div className="ra-head"><h3>Registrations</h3>
                    <span className={`ra-badge ${registrations.paused ? "" : "ok"}`}>{registrations.paused ? "Paused" : "Open"}</span></div>
                  <div className="ra-payments">
                    <p className="ra-muted ra-state">{registrations.paused
                      ? "New registrations are paused. The registration form shows the note below instead of the form. Students who already registered can still log in, pay and sign up for events."
                      : "Anyone can register. Pausing stops new sign-ups; students who already registered are not affected."}</p>
                    <label className="ra-grow">Note shown on the registration form while paused
                      <input value={regNote ?? registrations.message} maxLength={300} placeholder="Registrations are closed right now. Please check back later."
                        onChange={e => setRegNote(e.target.value)} /></label>
                    {registrations.paused
                      ? <button type="button" disabled={saving === "registrations"} onClick={() => void toggleRegistrations(true)} hidden={regNote === null}>Update note</button>
                      : null}
                    <button type="button" className={registrations.paused ? "" : "admin-danger"} disabled={saving === "registrations"}
                      onClick={() => void toggleRegistrations(!registrations.paused)}>{saving === "registrations" ? "Saving…" : registrations.paused ? "Resume registrations" : "Pause registrations"}</button>
                  </div>
                </section>}

                {blocked && <section className="registration-admin-entry">
                  <div className="ra-head"><h3>Blocked from registering</h3>
                    <span className="ra-badge">{blocked.length}</span></div>
                  <div className="ra-payments">
                    <p className="ra-muted ra-state">Emails or mobile numbers (one per line) that can't register. They see "Registration is already full, so you can't register." Numbers match with or without +91. Accounts that already exist are not removed.</p>
                    <label className="ra-grow">Blocked emails and numbers
                      <textarea rows={4} value={blockedText ?? blocked.join("\n")} onChange={e => setBlockedText(e.target.value)} placeholder={"name@example.com\n9876543210"} /></label>
                    <button type="button" disabled={saving === "blocked" || blockedText === null} onClick={() => void saveBlocked()}>{saving === "blocked" ? "Saving…" : "Save blocked list"}</button>
                  </div>
                </section>}

                {payments && <section className="registration-admin-entry">
                  <div className="ra-head"><h3>Payments</h3>
                    <span className={`ra-badge ${payments.paused ? "" : "ok"}`}>{payments.paused ? "Paused" : "Open"}</span></div>
                  <div className="ra-payments">
                    <p className="ra-muted ra-state">{payments.paused
                      ? "New payments are paused on both sites. Participants see the note below instead of the Pay button. Registration, accommodation requests and cash payments recorded by admins still work."
                      : "Participants can pay online. Pausing stops new payments on both sites; payments already in progress are still confirmed."}</p>
                    <label className="ra-grow">Note shown to participants while paused
                      <input value={pauseNote ?? payments.message} maxLength={300} placeholder="Payments are paused right now. Please check back later."
                        onChange={e => setPauseNote(e.target.value)} /></label>
                    {payments.paused
                      ? <button type="button" disabled={saving === "payments"} onClick={() => void togglePayments(true)} hidden={pauseNote === null}>Update note</button>
                      : null}
                    <button type="button" className={payments.paused ? "" : "admin-danger"} disabled={saving === "payments"}
                      onClick={() => void togglePayments(!payments.paused)}>{saving === "payments" ? "Saving…" : payments.paused ? "Resume payments" : "Pause payments"}</button>
                  </div>
                </section>}
                </details>}

                <section className="registration-admin-entry">
                  <div className="ra-head"><h3>Events at a glance</h3>{allowed("events") && <button type="button" onClick={() => setSection("events")}>Open events</button>}</div>
                  {!eventIds.length ? <p className="ra-muted">No events published yet.</p> : (
                    <div className="ra-table-wrap"><table className="ra-table">
                      <thead><tr><th>Event</th><th>Format</th><th>Registered</th><th>Teams</th><th>Solo / to pair</th></tr></thead>
                      <tbody>{eventIds.map(id => {
                        const s = eventSummary(id);
                        return <tr key={id}><td>{events[id]}</td><td className="ra-muted">{ruleText(id)}</td><td>{s.registered.length}</td><td>{s.teams.length}</td><td>{s.solo.length}</td></tr>;
                      })}</tbody>
                    </table></div>
                  )}
                </section>

                <div className="registration-admin-overview">
                  <Bars title="Top colleges" rows={colleges.slice(0, 8)} empty="No college registrations yet." />
                  <section className="registration-admin-entry">
                    <div className="ra-head"><h3>Latest sign-ups</h3>{allowed("participants") && <button type="button" onClick={() => setSection("participants")}>All participants</button>}</div>
                    {!participants.length && <p className="ra-muted">No registrations yet.</p>}
                    <ul className="ra-latest">
                      {[...participants].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 6).map(p => (
                        <li key={p._id}><span><strong>{p.fullName}</strong><small>{p.college} · {day(p.createdAt)}, {clock(p.createdAt)}</small></span>
                          <span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span></li>
                      ))}
                    </ul>
                  </section>
                </div>
              </>
            )}

            {section === "participants" && allowed("participants") && (
              <>
                <div className="ra-filters">
                  <label className="ra-grow">Search<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, login ID, email, phone, college or transaction ID" /></label>
                  <label>Event<select value={inEvent} onChange={e => setInEvent(e.target.value)}>
                    <option value="all">All events</option><option value="none">Not in any event</option>{eventIds.map(id => <option key={id} value={id}>{events[id]}</option>)}
                  </select></label>
                  <label>Degree / class<select value={degree} onChange={e => setDegree(e.target.value)}>
                    <option value="all">All</option>{degrees.map(d => <option key={d}>{d}</option>)}
                  </select></label>
                  <label>Sort<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}>
                    <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option><option value="college">College</option>
                  </select></label>
                  <button type="button" onClick={() => void exportParticipants().catch(() => setMessage("Could not export registrations."))} disabled={busy || !visible.length}>
                    Export Excel ({visible.length})
                  </button>
                </div>
                <div className="ra-chiprow" role="group" aria-label="Payment">
                  {([["all", "Everyone"], ["paid", "Paid"], ["pending", "Started paying"], ["unpaid", "Not paid"]] as const).map(([key, label]) => (
                    <button type="button" key={key} aria-pressed={payment === key} onClick={() => setPayment(key)}>{label} <span>{participants.filter(p => key === "all" || (key === "paid" ? paid(p) : key === "pending" ? pendingPay(p) : !paid(p))).length}</span></button>
                  ))}
                </div>
                <p className="ra-tip">Tap a student's row to see all their details and actions.</p>
                {!visible.length && !busy && <p className="ra-muted">No participants match these filters.</p>}
                {visible.length > 0 && (
                  <div className="ra-table-wrap"><table className="ra-table ra-people">
                    <thead><tr><th>Name</th><th>Login ID</th><th>College</th><th>Degree</th><th>Phone</th><th>Payment</th><th>ID card</th><th>Room</th><th>Events</th><th>Registered</th></tr></thead>
                    <tbody>{visible.map(p => (
                      <PersonRows key={p._id} p={p} open={open === p._id} onToggle={() => setOpen(open === p._id ? null : p._id)}
                        events={events} busy={busy} onDelete={() => void remove(p)} onChangeEmail={() => void changeEmail(p)}
                        confirming={saving === p._id} onConfirmPayment={() => void confirmPayment(p)} payNote={payNotes[p._id]} />
                    ))}</tbody>
                  </table></div>
                )}
              </>
            )}

            {section === "accommodation" && allowed("accommodation") && (() => {
              const view = accView ?? (me?.role === "hospitality" ? "board" : "table");
              const accCard = (p: Participant) => {
                const st = accStatus(p);
                const canAssign = paid(p) && !isSchool(p);
                const room = rooms[p._id] ?? p.accommodation?.location ?? "";
                const working = saving === p._id;
                return <li key={p._id} id={`acc-${p._id}`} className={`ra-pcard ra-acc-card${accVisible.length === 1 && accQuery.trim() ? " is-found" : ""}`}>
                  <div className="ra-pcard-main">
                    <strong>{p.fullName}</strong>
                    <span className="ra-muted">{p.registrationId || "No ID"} · {p.gender || "Gender not given"} · {p.college}</span>
                    <span className="ra-pcard-meta">{p.mobile && <a href={`tel:${p.mobile}`}>{p.mobile}</a>}
                      <span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span>
                      {p.extraRoom?.status === "paid" && <span className="ra-badge ok" title={p.extraRoom.receipt || ""}>Room ₹{p.extraRoom.amount} paid</span>}
                      {p.extraRoom?.status === "declined" && <span className="ra-badge">Declined paid room</span>}
                      {p.extraRoom?.status === "created" && <><span className="ra-badge warn" title="The student opened the ₹663 payment but the site did not hear back that it was paid">Room payment started</span>
                        <button type="button" className="ra-confirm-pay" disabled={busy || saving === `room-${p._id}`} title="Checks Razorpay and confirms the room only if Razorpay captured the full ₹663"
                          onClick={() => void confirmRoomPayment(p)}>{saving === `room-${p._id}` ? "Checking…" : "Confirm room payment"}</button></>}
                      {payNotes[`room-${p._id}`] && <small className={`ra-pay-note${payNotes[`room-${p._id}`].ok ? " ok" : ""}`} role="status">{payNotes[`room-${p._id}`].text}</small>}
                      {p.collegeId && <a href={idCardUrl(p)} target="_blank" rel="noopener noreferrer">College ID</a>}</span>
                    {st === "cancelled" && p.accommodation?.cancelReason && <small className="ra-muted">Reason: {p.accommodation.cancelReason}</small>}
                  </div>
                  <div className="ra-acc-do">
                    {canAssign && st !== "cancelled"
                      ? <input className="ra-room" aria-label={`Hostel and room for ${p.fullName}`} value={room} maxLength={160} placeholder="Hostel and room, e.g. H12 / 204" onChange={e => setRooms(r => ({ ...r, [p._id]: e.target.value }))} />
                      : p.accommodation?.location ? <span>Room: <b>{p.accommodation.location}</b></span> : null}
                    <div className="ra-pcard-actions">
                      {!canAssign && st !== "cancelled" && <span className="ra-muted">{isSchool(p) ? "Not eligible (school student)" : "Can't allot until paid"}</span>}
                      {canAssign && st !== "cancelled" && <button type="button" className="ra-primary" disabled={working || !room.trim() || (st === "allotted" && room.trim() === (p.accommodation?.location || ""))}
                        onClick={() => void setAccommodation(p, "allotted")}>{working ? "Saving…" : st === "allotted" ? "Update room" : "Allot"}</button>}
                      {canAssign && st === "cancelled" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Reopen</button>}
                      {st === "waitlisted" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Move to pending</button>}
                      {st === "pending" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "waitlisted")}>To waitlist</button>}
                      {st === "allotted" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Back to pending</button>}
                      {st !== "cancelled" && <button type="button" className="admin-danger" disabled={working} onClick={() => void setAccommodation(p, "cancelled")}>Cancel</button>}
                    </div>
                  </div>
                </li>;
              };
              return <>
                <dl className="registration-admin-stats">
                  <div><dt>Requested</dt><dd>{roomSeekers.length}</dd></div>
                  <div><dt>Pending</dt><dd className="ra-warn">{accCount("pending")}</dd></div>
                  <div><dt>Awaiting payment</dt><dd>{accCount("awaiting_payment")}</dd></div>
                  <div><dt>Waitlisted</dt><dd>{accCount("waitlisted")}</dd></div>
                  <div><dt>Allotted</dt><dd className="ra-good">{accCount("allotted")}</dd></div>
                  <div><dt>Cancelled</dt><dd>{accCount("cancelled")}</dd></div>
                  {capacity && <div><dt>Male rooms left</dt><dd>{Math.max(0, capacity.male.cap - capacity.male.reserved)}<small className="ra-muted"> of {capacity.male.cap}</small></dd></div>}
                  {capacity && <div><dt>Female rooms left</dt><dd>{Math.max(0, capacity.female.cap - capacity.female.reserved)}<small className="ra-muted"> of {capacity.female.cap}</small></dd></div>}
                </dl>
                <div className="ra-table-wrap"><table className="ra-table ra-gender-table">
                  <thead><tr><th>Gender</th><th>Requested</th><th>Pending</th><th>Awaiting payment</th><th>Waitlisted</th><th>Allotted</th><th>Cancelled</th><th>Rooms left</th></tr></thead>
                  <tbody>{genderRows.map(row => (
                    <tr key={row.label} className={row.total ? "ra-total" : undefined}>
                      <td>{row.label}</td><td>{row.people.length}</td>
                      <td>{row.people.filter(p => accStatus(p) === "pending").length}</td>
                      <td>{row.people.filter(p => accStatus(p) === "awaiting_payment").length}</td>
                      <td>{row.people.filter(p => accStatus(p) === "waitlisted").length}</td>
                      <td>{row.people.filter(p => accStatus(p) === "allotted").length}</td>
                      <td>{row.people.filter(p => accStatus(p) === "cancelled").length}</td>
                      <td>{row.room ? <>{Math.max(0, row.room.cap - row.room.reserved)}<span className="ra-muted"> of {row.room.cap}</span></> : <span className="ra-muted">—</span>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
                <p className="ra-tip">Rooms can be allotted once a student has paid. Class 11 and 12 students are not offered accommodation.</p>
                <details className="registration-admin-entry ra-controls">
                <summary>Settings: room limits and accommodation requests</summary>
                {accRequests && <section className="registration-admin-entry">
                  <div className="ra-head"><h3>Accommodation requests</h3>
                    <span className={`ra-badge ${accRequests.closed ? "" : "ok"}`}>{accRequests.closed ? "Closed" : "Open"}</span></div>
                  <div className="ra-payments">
                    <p className="ra-muted ra-state">{accRequests.closed
                      ? "Students can't ask for a room any more, not even for the waitlist; they see the note below. Students who already asked keep their place, and unpaid requests are still checked (Pending or Waitlisted) when they pay."
                      : "Students can ask for a room. If rooms are full they join the waitlist. Closing stops new requests; students who already asked are not affected."}</p>
                    <label className="ra-grow">Note shown to students while closed
                      <input value={accNote ?? accRequests.message} maxLength={300} placeholder="Accommodation requests are closed. We are not accepting new accommodation requests."
                        onChange={e => setAccNote(e.target.value)} /></label>
                    {accRequests.closed
                      ? <button type="button" disabled={saving === "accRequests"} onClick={() => void toggleAccommodationRequests(true)} hidden={accNote === null}>Update note</button>
                      : null}
                    <button type="button" className={accRequests.closed ? "" : "admin-danger"} disabled={saving === "accRequests"}
                      onClick={() => void toggleAccommodationRequests(!accRequests.closed)}>{saving === "accRequests" ? "Saving…" : accRequests.closed ? "Reopen accommodation requests" : "Close accommodation requests"}</button>
                  </div>
                </section>}
                {capacity && <form className="ra-capacity" onSubmit={saveCapacity}>
                  <strong>Room limits</strong>
                  <label>Male<input type="number" min={capacity.male.reserved} step={1} required value={capDraft?.male ?? String(capacity.male.cap)}
                    onChange={e => setCapDraft({ male: e.target.value, female: capDraft?.female ?? String(capacity.female.cap) })} /></label>
                  <label>Female<input type="number" min={capacity.female.reserved} step={1} required value={capDraft?.female ?? String(capacity.female.cap)}
                    onChange={e => setCapDraft({ male: capDraft?.male ?? String(capacity.male.cap), female: e.target.value })} /></label>
                  <button type="submit" disabled={!capDraft || saving === "capacity"}>{saving === "capacity" ? "Saving…" : "Save limits"}</button>
                  {capDraft && <button type="button" onClick={() => setCapDraft(null)}>Reset</button>}
                  <span className="ra-muted">Taken: {capacity.male.reserved} male, {capacity.female.reserved} female. A limit can't go below the rooms already taken.</span>
                </form>}
                </details>
                <div className="ra-roompay">
                  <strong>Paid rooms (₹663)</strong>
                  <button type="button" aria-pressed={accFilter === "room_paid"} onClick={() => { setAccView("table"); setAccFilter("room_paid"); }}>Paid <b>{roomPayCount.paid}</b></button>
                  <button type="button" aria-pressed={accFilter === "room_to_pay"} onClick={() => { setAccView("table"); setAccFilter("room_to_pay"); }}>Still to pay <b>{roomPayCount.to_pay}</b></button>
                  <button type="button" aria-pressed={accFilter === "room_declined"} onClick={() => { setAccView("table"); setAccFilter("room_declined"); }}>Declined <b>{roomPayCount.declined}</b></button>
                  <button type="button" aria-pressed={accFilter === "room_started"} title="Opened the ₹663 payment but the site did not hear back. Use Confirm room payment to check Razorpay."
                    onClick={() => { setAccView("table"); setAccFilter("room_started"); }}>Payment started <b>{roomPayCount.started}</b></button>
                  <span className="ra-muted">₹{roomPayCount.amount.toLocaleString("en-IN")} collected{roomPayCount.to_pay_fee_first ? ` · ${roomPayCount.to_pay_fee_first} of those still to pay must pay the registration fee first` : ""}. Deadline 4 Jan, 12 noon. Tap a number to see the list, then Export Excel.</span>
                </div>
                <div className="ra-filters">
                  <label className="ra-grow">Find a student<input type="search" value={accQuery} onChange={e => setAccQuery(e.target.value)} placeholder="Name, login ID, college, phone or room" /></label>
                  <div className="ra-seg" role="group" aria-label="View">
                    <button type="button" aria-pressed={view === "board"} onClick={() => { setAccView("board"); setAccFilter("requested"); }}>Board</button>
                    <button type="button" aria-pressed={view === "table"} onClick={() => setAccView("table")}>Table</button>
                  </div>
                  {view === "table" && <label>Status<select value={accFilter} onChange={e => setAccFilter(e.target.value as typeof accFilter)}>
                    <option value="requested">All requests</option><option value="pending">Pending</option><option value="awaiting_payment">Awaiting payment</option><option value="waitlisted">Waitlisted</option><option value="allotted">Allotted</option><option value="cancelled">Cancelled</option>
                    <option value="room_paid">Paid room (₹663)</option><option value="room_to_pay">Still to pay ₹663</option><option value="room_declined">Declined paid room</option><option value="room_started">Room payment started</option>
                  </select></label>}
                  <button type="button" onClick={() => void exportAccommodation().catch(() => setMessage("Could not export accommodation."))} disabled={busy || !accVisible.length}>
                    Export Excel ({accVisible.length})
                  </button>
                </div>
                {!accVisible.length && !busy && <p className="ra-muted">{roomSeekers.length ? "Nobody matches these filters." : "No accommodation requests yet."}</p>}
                {accVisible.length > 0 && view === "board" && (() => {
                  const columns: { key: AccommodationStatus; title: string; tip: string }[] = [
                    { key: "pending", title: "Pending", tip: "Paid and waiting for a room: type the hostel and room, then Allot." },
                    { key: "awaiting_payment", title: "Awaiting payment", tip: "Asked for a room but hasn't paid yet. Nothing to do until they pay." },
                    { key: "waitlisted", title: "Waitlisted", tip: "Rooms were full. Move to Pending when a room frees up." },
                    { key: "allotted", title: "Allotted", tip: "Room given. Change the room and press Update room if needed." }
                  ];
                  const cancelled = accVisible.filter(p => accStatus(p) === "cancelled");
                  return <>
                    <div className="ra-board">
                      {columns.map(col => {
                        const people = accVisible.filter(p => accStatus(p) === col.key);
                        return <section key={col.key} className={`ra-board-col is-${col.key}`}>
                          <h3>{col.title} <span className="ra-badge">{people.length}</span></h3>
                          <p className="ra-tip">{col.tip}</p>
                          <ul className="ra-pcards">{people.map(p => accCard(p))}</ul>
                          {!people.length && <p className="ra-muted">Nobody here.</p>}
                        </section>;
                      })}
                    </div>
                    {cancelled.length > 0 && <details className="registration-admin-entry"><summary>Cancelled ({cancelled.length})</summary><ul className="ra-pcards">{cancelled.map(p => accCard(p))}</ul></details>}
                  </>;
                })()}
                {accVisible.length > 0 && view === "table" && (
                  <div className="ra-table-wrap"><table className="ra-table ra-acc-table">
                    <thead><tr><th>Name</th><th>Login ID</th><th>Gender</th><th>College</th><th>Phone</th><th>Payment</th><th>ID card</th><th>Status</th><th>Hostel / room</th><th>Actions</th></tr></thead>
                    <tbody>{accVisible.map(p => {
                      const st = accStatus(p);
                      const canAssign = paid(p) && !isSchool(p);
                      const room = rooms[p._id] ?? p.accommodation?.location ?? "";
                      const working = saving === p._id;
                      return <tr key={p._id}>
                        <td><strong>{p.fullName}</strong></td><td>{p.registrationId || "—"}</td><td>{p.gender || "—"}</td><td>{p.college}</td><td>{p.mobile}</td>
                        <td><span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span>
                          {p.extraRoom?.status === "paid" && <span className="ra-badge ok" title={p.extraRoom.receipt || ""}>Room ₹{p.extraRoom.amount} paid</span>}
                          {p.extraRoom?.status === "declined" && <span className="ra-badge">Declined paid room</span>}
                      {p.extraRoom?.status === "created" && <><span className="ra-badge warn" title="The student opened the ₹663 payment but the site did not hear back that it was paid">Room payment started</span>
                        <button type="button" className="ra-confirm-pay" disabled={busy || saving === `room-${p._id}`} title="Checks Razorpay and confirms the room only if Razorpay captured the full ₹663"
                          onClick={() => void confirmRoomPayment(p)}>{saving === `room-${p._id}` ? "Checking…" : "Confirm room payment"}</button></>}
                      {payNotes[`room-${p._id}`] && <small className={`ra-pay-note${payNotes[`room-${p._id}`].ok ? " ok" : ""}`} role="status">{payNotes[`room-${p._id}`].text}</small>}</td>
                        <td>{p.collegeId ? <a href={idCardUrl(p)} target="_blank" rel="noopener noreferrer">View</a> : <span className="ra-muted">—</span>}</td>
                        <td><span className={`ra-badge ${accBadge(st)}`}>{accLabel(st)}</span>
                          {st === "cancelled" && p.accommodation?.cancelReason && <small className="ra-muted ra-cancel-reason">Reason: {p.accommodation.cancelReason}</small>}</td>
                        <td>{canAssign && st !== "cancelled"
                          ? <input className="ra-room" aria-label={`Hostel and room for ${p.fullName}`} value={room} maxLength={160}
                              placeholder="e.g. Hostel 12, Room 204" onChange={e => setRooms(r => ({ ...r, [p._id]: e.target.value }))} />
                          : <span className={p.accommodation?.location ? "" : "ra-muted"}>{p.accommodation?.location || "—"}</span>}</td>
                        <td className="ra-actions">
                          {!canAssign && st !== "cancelled" && <span className="ra-muted">{isSchool(p) ? "Not eligible" : "Awaiting payment"}</span>}
                          {canAssign && st !== "cancelled" && <button type="button" disabled={working || !room.trim() || (st === "allotted" && room.trim() === (p.accommodation?.location || ""))}
                            onClick={() => void setAccommodation(p, "allotted")}>{st === "allotted" ? "Update room" : "Allot"}</button>}
                          {canAssign && st === "cancelled" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Reopen</button>}
                          {st === "waitlisted" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Move to pending</button>}
                          {st === "pending" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "waitlisted")}>Send to waitlist</button>}
                          {st === "allotted" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "pending")}>Send to pending</button>}
                          {st === "allotted" && <button type="button" disabled={working} onClick={() => void setAccommodation(p, "waitlisted")}>Send to waitlist</button>}
                          {st !== "cancelled" && <button type="button" className="admin-danger" disabled={working} onClick={() => void setAccommodation(p, "cancelled")}>Cancel</button>}
                        </td>
                      </tr>;
                    })}</tbody>
                  </table></div>
                )}
              </>;
            })()}

            {section === "email" && allowed("email") && (
              <>
                <section className="registration-admin-entry">
                  <h3>1. Choose recipients</h3>
                  <fieldset className="ra-mail-events">
                    <legend>Events <span className="ra-muted">(tick none for everyone; ticking several includes anyone in any of them)</span></legend>
                    {eventIds.map(id => (
                      <label key={id}><input type="checkbox" checked={mailEvents.includes(id)}
                        onChange={e => setMailEvents(list => e.target.checked ? [...list, id] : list.filter(x => x !== id))} /> {events[id]}</label>
                    ))}
                    <label><input type="checkbox" checked={mailNoEvents} onChange={e => setMailNoEvents(e.target.checked)} /> Not registered for any event yet</label>
                  </fieldset>
                  <div className="ra-filters">
                    <label>Accommodation<select value={mailAcc} onChange={e => setMailAcc(e.target.value as typeof mailAcc)}>
                      <option value="all">Anyone</option><option value="requested">Requested accommodation</option><option value="pending">Pending</option><option value="awaiting_payment">Awaiting payment</option><option value="waitlisted">Waitlisted</option>
                      <option value="allotted">Allotted</option><option value="cancelled">Cancelled (full)</option><option value="not_requested">Did not request</option>
                    </select></label>
                    <label>Payment<select value={mailPay} onChange={e => setMailPay(e.target.value as typeof mailPay)}>
                      <option value="all">Anyone</option><option value="paid">Paid</option><option value="unpaid">Not paid</option>
                    </select></label>
                    <label>Gender<select value={mailGender} onChange={e => setMailGender(e.target.value)}>
                      <option value="all">Anyone</option>{genders.map(g => <option key={g}>{g}</option>)}
                    </select></label>
                    <button type="button" onClick={() => { setMailEvents([]); setMailNoEvents(false); setMailAcc("all"); setMailPay("all"); setMailGender("all"); }}>Clear filters</button>
                  </div>
                  <details className="ra-mail-only" open={!!mailOnlyText}>
                    <summary>Send only to specific people (paste their emails)</summary>
                    <textarea value={mailOnlyText} rows={3} onChange={e => setMailOnlyText(e.target.value)}
                      placeholder="Paste email addresses, separated by commas or new lines. The filters above are ignored while this has emails." />
                    {mailOnly && <p className="ra-muted">{recipients.length} of {mailOnly.size} emails match a participant. <button type="button" onClick={() => setMailOnlyText("")}>Clear and use filters</button></p>}
                  </details>
                  <details className="ra-mail-list">
                    <summary><strong>{recipients.length}</strong> {recipients.length === 1 ? "recipient" : "recipients"} — show list</summary>
                    {recipients.length ? <ul>{recipients.map(p => <li key={p._id}>{p.fullName} <span className="ra-muted">{p.email}</span></li>)}</ul>
                      : <p className="ra-muted">Nobody matches these filters.</p>}
                  </details>
                </section>

                <form className="registration-admin-entry ra-mail-compose" onSubmit={sendEmail}>
                  <h3>2. Write the email</h3>
                  <label>Subject<input value={mailSubject} maxLength={200} required onChange={e => setMailSubject(e.target.value)} placeholder="e.g. Hostel check-in details" /></label>
                  <label>Message<textarea ref={mailBodyRef} value={mailBody} maxLength={10000} required rows={9} onChange={e => setMailBody(e.target.value)}
                    placeholder={"Write your message here. Leave a blank line between paragraphs. Use the buttons below to add each person's details, like {firstName} or {events}."} /></label>
                  <PlaceholderBar onInsert={token => insertToken(mailBodyRef.current, mailBody, setMailBody, token)} />
                  <AttachmentPicker files={mailFiles} setFiles={setMailFiles} />
                  <div className="ra-sign">
                    <label>Your name<input value={sign.name} maxLength={80} onChange={e => setSign({ ...sign, name: e.target.value })} placeholder="e.g. Ravi Kumawat" /></label>
                    <label>Your role<input value={sign.role} maxLength={80} onChange={e => setSign({ ...sign, role: e.target.value })} placeholder="e.g. Overall Coordinator Genvision'27" /></label>
                  </div>
                  <p className="ra-muted">Each email starts with "Dear &lt;name&gt;," and ends with "Regards," your name and role (or "Genvision 2027 Team" if left blank), the Symbiotek logo and "Symbiotek Council 2026-27, Biosciences and Bioengineering Dept., IIT Bombay." Placeholders like {"{events}"} are filled in for each person; attachments are sent as download links.</p>
                  <EmailPreview people={recipients} subject={mailSubject} message={mailBody} sign={sign} attachments={mailFiles} />
                  <div className="ra-mail-actions">
                    <button type="submit" className="ra-send" disabled={!recipients.length || !mailSubject.trim() || !mailBody.trim() || saving === "email" || mailJob?.status === "sending"}>
                      {saving === "email" ? "Starting…" : `Send to ${recipients.length} ${recipients.length === 1 ? "person" : "people"}`}</button>
                  </div>
                  {mailJob && <div className="ra-mail-job" role="status">
                    <strong>{mailJob.status === "sending" ? "Sending…" : mailJob.status === "done" ? "Finished" : "Stopped"}</strong>{" "}
                    &ldquo;{mailJob.subject}&rdquo;: {mailJob.sent} of {mailJob.total} sent{mailJob.failed ? `, ${mailJob.failed} failed` : ""}.
                    <meter min={0} max={mailJob.total} value={mailJob.sent + mailJob.failed} aria-label="Sending progress" />
                    {mailJob.failedEmails.length > 0 && <p className="ra-muted">Not delivered: {mailJob.failedEmails.join(", ")}</p>}
                    {mailJob.status !== "sending" && mailJob.failedEmails.length > 0 && (
                      <button type="button" className="ra-send" onClick={() => {
                        setMailOnlyText(mailJob.failedEmails.join(", "));
                        if (lastMail && !mailSubject.trim() && !mailBody.trim()) { setMailSubject(lastMail.subject); setMailBody(lastMail.body); setMailFiles(lastMail.files); }
                        document.querySelector(".ra-mail-only")?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}>Set up a resend to these {mailJob.failedEmails.length}</button>
                    )}
                    {!!mailJob.errors?.length && <p className="ra-muted">Reason: {mailJob.errors.join(" · ")}</p>}
                  </div>}
                </form>
                <EmailLog participants={participants} />
              </>
            )}

            {section === "announcements" && allowed("announcements") && <AnnouncementsAdmin />}

            {section === "nearby" && allowed("nearby") && <NearbyAdmin />}

            {section === "users" && allowed("users") && <UsersAdmin events={events} selfEmail={me?.email || ""} />}

            {section === "events" && allowed("events") && (
              <>
                {isTech && <p className="ra-muted">Event details and team sizes are edited in the <a href={`${MAIN_SITE}/admin`}>main site admin</a>.</p>}
                {!eventIds.length && !busy && <p className="ra-muted">No events found.</p>}
                {eventIds.map(id => {
                  const s = eventSummary(id);
                  const pairing = (rules[id]?.min || 1) > 1;
                  const canTeam = (rules[id]?.max || 1) > 1;
                  const picked = (teamPick[id] || []).filter(pid => s.solo.some(p => p._id === pid));
                  const nameDraft = teamNameDraft[id] || "";
                  const target = s.teams.find(t => t.name.trim().toLowerCase() === nameDraft.trim().toLowerCase());
                  const teamWorking = saving === `team-${id}`;
                  const seats = rules[id]?.seats || 0;
                  const seatValue = seatDraft[id] ?? String(seats || "");
                  const seatMode = rules[id]?.seatMode || "students";
                  const modeValue = modeDraft[id] ?? seatMode;
                  const used = seatsUsed(id, seatMode);
                  const unit = seatMode === "entries" ? "places" : "seats";
                  const togglePick = (pid: string) => setTeamPick(t => ({ ...t, [id]: picked.includes(pid) ? picked.filter(x => x !== pid) : [...picked, pid] }));
                  return (
                    <details className="registration-admin-entry ra-event" key={id} open={me?.role === "event" || undefined}>
                      <summary>
                        <span>{events[id]}</span>
                        <span className="ra-chips">
                          <span className="ra-chip">{s.registered.length} registered</span>
                          {s.teams.length > 0 && <span className="ra-chip">{s.teams.length} {s.teams.length === 1 ? "team" : "teams"}</span>}
                          {s.solo.length > 0 && <span className={`ra-chip ${pairing ? "warn" : ""}`}>{s.solo.length} {pairing ? "to pair" : "solo"}</span>}
                          {seats > 0 && <span className={`ra-chip ${used >= seats ? "warn" : ""}`}>{used >= seats ? "Full · " : ""}{used}/{seats} {unit}</span>}
                          <span className="ra-muted">{ruleText(id)}</span>
                        </span>
                      </summary>
{isTech ? (
                      <form className="ra-filters ra-seats" onSubmit={e => { e.preventDefault(); void saveSeats(id); }}>
                        <label>Seat limit<input type="number" min={0} step={1} value={seatValue} placeholder="No limit"
                          onChange={e => setSeatDraft(d => ({ ...d, [id]: e.target.value }))} /></label>
                        <label>Count seats by<select value={modeValue} onChange={e => setModeDraft(d => ({ ...d, [id]: e.target.value as "students" | "entries" }))}>
                          <option value="students">Students (each person)</option>
                          <option value="entries">Entries (each team counts as 1, plus each solo)</option>
                        </select></label>
                        <button type="submit" disabled={saving === `seats-${id}` || (seatValue === String(seats || "") && modeValue === seatMode)}>{saving === `seats-${id}` ? "Saving…" : "Save seats"}</button>
                        <span className="ra-muted">{seats ? `${used} of ${seats} ${unit} taken${seatMode === "entries" ? ` (${s.teams.length} teams + ${s.solo.length} solo)` : ""}${used >= seats ? (seatMode === "entries" ? " · new teams and solo entries closed; members can still join existing teams" : " · registration closed for new students") : ""}` : "No limit. Leave empty or 0 for unlimited."}</span>
                      </form>
                      ) : (seats > 0 && <p className="ra-muted">Seat limit: {seats} {unit} · {used} taken. Ask Tech to change it.</p>)}
                      {(() => {
                        const tab = evTab[id] || "students";
                        const here = present[id] || {};
                        const presentCount = s.registered.filter(p => here[p._id]).length;
                        const q = (evQuery[id] || "").trim().toLowerCase();
                        const hit = (p: Participant, team = "") => !q || [p.fullName, p.registrationId, p.college, p.mobile, team].some(v => v?.toLowerCase().includes(q));
                        const showP = (p: Participant) => tab !== "attendance" || (arrived[id] || "all") === "all" || ((arrived[id] === "present") === !!here[p._id]);
                        const person = (p: Participant, extra: React.ReactNode = null) => (
                          <li key={p._id} className={`ra-pcard${tab === "attendance" && here[p._id] ? " is-present" : ""}`}>
                            <div className="ra-pcard-main">
                              <strong>{p.fullName}</strong>
                              <span className="ra-muted">{p.registrationId || "No ID"} · {p.college}</span>
                              <span className="ra-pcard-meta">{p.mobile && <a href={`tel:${p.mobile}`}>{p.mobile}</a>}<span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span>
                                {tab === "students" && here[p._id] && <span className="ra-badge ok">Present</span>}</span>
                            </div>
                            {extra && <div className="ra-pcard-actions">{extra}</div>}
                          </li>
                        );
                        const presentBtn = (p: Participant) => <button type="button" className={`ra-present${here[p._id] ? " is-on" : ""}`} onClick={() => void markPresent(id, [p._id], !here[p._id])}>{here[p._id] ? "✓ Present" : "Mark present"}</button>;
                        const teams = s.teams.filter(t => t.members.some(p => hit(p, t.name)));
                        const solos = s.solo.filter(p => hit(p));
                        const tabs: [typeof tab, string][] = [["students", `Students (${s.registered.length})`], ["attendance", `Attendance (${presentCount}/${s.registered.length})`], ...(canTeam ? [["teams", `Teams (${s.teams.length})`] as [typeof tab, string]] : []),
                          ...(s.registered.some(p => labRanking(p, id).length) ? [["prefs", `Lab preferences (${s.registered.filter(p => labRanking(p, id).length).length}/${s.registered.length})`] as [typeof tab, string]] : [])];
                        return <>
                          <div className="ra-subtabs" role="tablist">
                            {tabs.map(([key, label]) => <button type="button" role="tab" key={key} aria-pressed={tab === key} onClick={() => setEvTab(t => ({ ...t, [id]: key }))}>{label}</button>)}
                          </div>
                          {tab === "prefs" && (() => {
                            const { people, demand, ranked } = labPrefs(id);
                            const show = prefsShow[id] || "all";
                            const rows = people.filter(x => hit(x.p) && (show === "all" || (show === "ranked") === !!x.rank.length));
                            return <div className="ra-prefs">
                              <dl className="registration-admin-stats ra-ev-stats">
                                <div><dt>Ranked</dt><dd className="ra-good">{ranked}</dd></div>
                                <div><dt>Not ranked yet</dt><dd className={people.length - ranked ? "ra-warn" : ""}>{people.length - ranked}</dd></div>
                                <div><dt>Registered</dt><dd>{people.length}</dd></div>
                              </dl>
                              <div className="ra-ev-tools">
                                <label className="ra-grow">Find a student<input type="search" value={evQuery[id] || ""} onChange={e => setEvQuery(qq => ({ ...qq, [id]: e.target.value }))} placeholder="Name, login ID, college, phone" /></label>
                                <div className="ra-seg" role="group" aria-label="Show">
                                  {([["all", "Everyone"], ["ranked", "Ranked"], ["missing", "Not ranked"]] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={show === k} onClick={() => setPrefsShow(v => ({ ...v, [id]: k }))}>{l}</button>)}
                                </div>
                                <button type="button" onClick={() => exportLabPrefs(id)}>Export Excel</button>
                              </div>
                              <h4 className="ra-prefs-h">Demand for each lab</h4>
                              <div className="ra-table-wrap"><table className="ra-table ra-prefs-demand">
                                <thead><tr><th>#</th><th>Lab</th><th>1st choice</th><th>In top 4</th><th>Average rank</th></tr></thead>
                                <tbody>{demand.map((d, i) => <tr key={d.lab}><td className="ra-muted">{i + 1}</td><td>{d.lab}</td><td>{d.first}</td><td><b>{d.top4}</b></td><td>{d.avg.toFixed(1)}</td></tr>)}</tbody>
                              </table></div>
                              <h4 className="ra-prefs-h">Students ({rows.length})</h4>
                              <div className="ra-table-wrap"><table className="ra-table ra-prefs-people">
                                <thead><tr><th>Student</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th><th>Full ranking</th></tr></thead>
                                <tbody>{rows.map(({ p, rank, at }) => <tr key={p._id}>
                                  <td><strong>{p.fullName}</strong><br /><span className="ra-muted">{p.registrationId || "No ID"} · {p.college}</span></td>
                                  {rank.length ? <>
                                    {[0, 1, 2, 3].map(i => <td key={i}>{rank[i] || ""}</td>)}
                                    <td><details><summary>All {rank.length}{at ? ` · ${day(at)}` : ""}</summary><ol>{rank.map(l => <li key={l}>{l}</li>)}</ol></details></td>
                                  </> : <td colSpan={5} className="ra-muted">Not ranked yet</td>}
                                </tr>)}</tbody>
                              </table></div>
                            </div>;
                          })()}

                          {tab === "students" && <dl className="registration-admin-stats ra-ev-stats">
                            <div><dt>Registered</dt><dd>{s.registered.length}</dd></div>
                            {canTeam && <div><dt>Teams</dt><dd>{s.teams.length}</dd></div>}
                            <div><dt>{pairing ? "Solo, to pair" : canTeam ? "Without a team" : "Individual"}</dt><dd className={pairing && s.solo.length ? "ra-warn" : ""}>{s.solo.length}</dd></div>
                            {seats > 0 && <div><dt>{unit === "seats" ? "Seats left" : "Places left"}</dt><dd className={used >= seats ? "ra-warn" : "ra-good"}>{Math.max(0, seats - used)}<small className="ra-muted"> of {seats}</small></dd></div>}
                          </dl>}
                          {tab === "attendance" && <dl className="registration-admin-stats ra-ev-stats">
                            <div><dt>Present</dt><dd className="ra-good">{presentCount}</dd></div>
                            <div><dt>Not yet arrived</dt><dd className="ra-warn">{s.registered.length - presentCount}</dd></div>
                            <div><dt>Registered</dt><dd>{s.registered.length}</dd></div>
                          </dl>}

                          {tab !== "prefs" && <div className="ra-ev-tools">
                            <label className="ra-grow">Find a student{canTeam ? " or team" : ""}<input type="search" value={evQuery[id] || ""} onChange={e => setEvQuery(qq => ({ ...qq, [id]: e.target.value }))} placeholder={`Name, login ID, college, phone${canTeam ? " or team" : ""}`} /></label>
                            {tab === "students" && <>
                              <button type="button" disabled={!s.registered.length} onClick={() => void copyContacts(id)}>Copy contact list</button>
                              <button type="button" disabled={!s.registered.length} onClick={() => void exportEvent(id).catch(() => setMessage("Could not export this event."))}>Export Excel</button>
                            </>}
                            {tab === "attendance" && <div className="ra-seg" role="group" aria-label="Show">
                              {([["all", "Everyone"], ["waiting", "Not yet arrived"], ["present", "Present"]] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={(arrived[id] || "all") === k} onClick={() => setArrived(a => ({ ...a, [id]: k }))}>{l}</button>)}
                            </div>}
                          </div>}
                          {tab === "students" && <p className="ra-tip">Everyone registered for this event. <b>Copy contact list</b> copies names and phone numbers (e.g. to make a WhatsApp group).</p>}
                          {tab === "attendance" && <p className="ra-tip">On event day, tap <b>Mark present</b> as each student arrives{canTeam ? <>, or <b>Check in team</b> for a whole team</> : null}. Tap again to undo. Everyone signed in to this event sees the same list.</p>}
                          {tab === "teams" && <p className="ra-tip">Tick students who don&apos;t have a team, then type a team name in the dark bar at the bottom and press <b>Make team</b>. Type an existing team&apos;s name to add them to it. Teams can have up to {rules[id]?.max} members{pairing ? `; this event needs at least ${rules[id]?.min}` : ""}.</p>}
                          {!s.registered.length && <p className="ra-muted">Nobody has registered yet.</p>}

                          {tab === "students" && <>
                            {(() => {
                              const subs = s.registered.map(p => { const a0 = answersFor(p, id); return { p, a: a0 ? { ...a0, answers: a0.answers.filter(x => x.question !== LAB_PREFS_Q) } : a0 }; }).filter(x => x.a?.answers?.length);
                              if (!subs.length) return null;
                              const first = subs[0].a!.answers[0]?.question || "Answer";
                              return (
                                <div className="ra-subs">
                                  <h4>Submissions <span className="ra-muted">({subs.length})</span></h4>
                                  <div className="ra-table-wrap"><table className="ra-table ra-ev-table">
                                    <thead><tr><th>Student</th><th>College</th><th>{first}</th><th>Submitted</th><th>All answers</th></tr></thead>
                                    <tbody>{subs.filter(({ p }) => hit(p)).map(({ p, a }) => <tr key={p._id}>
                                      <td><strong>{p.fullName}</strong><span className="ra-id">{p.registrationId || ""}</span></td>
                                      <td className="ra-muted">{p.college}</td>
                                      <td className="ra-clip">{a!.answers[0]?.answer || "—"}</td>
                                      <td className="ra-nowrap ra-muted">{a!.submittedAt ? `${day(a!.submittedAt)}, ${clock(a!.submittedAt)}` : ""}</td>
                                      <td><details className="ra-sub"><summary>View</summary><dl>{a!.answers.map((x, i) => <div key={i}><dt>{x.question}</dt><dd>{x.answer || "—"}</dd></div>)}</dl></details></td>
                                    </tr>)}</tbody>
                                  </table></div>
                                </div>
                              );
                            })()}
                          </>}

                          {(tab === "students" || tab === "attendance") && s.registered.length > 0 && (() => {
                            const att = tab === "attendance";
                            const cols = 5 + (att ? 1 : 0);
                            const groups = [
                              ...teams.map(t => ({ key: `t-${t.name}`, team: t, title: t.name, list: t.members.filter(showP) })),
                              { key: "solo", team: null as null | typeof teams[number], title: canTeam ? (pairing ? "Solo, to pair into teams" : "Without a team") : "", list: solos.filter(showP) }
                            ].filter(g => g.list.length);
                            let n = 0;
                            return <div className="ra-table-wrap ra-ev-people"><table className="ra-table ra-ev-table">
                              <thead><tr><th>#</th><th>Student</th><th>College</th><th>Phone</th><th>{att ? "Status" : "Payment"}</th>{att && <th>Check in</th>}</tr></thead>
                              {groups.map(g => {
                                const ids = g.team ? g.team.members.map(p => p._id) : [];
                                const all = ids.length > 0 && ids.every(x => here[x]);
                                return <tbody key={g.key}>
                                  {g.title && <tr className="ra-group-row"><td colSpan={cols}>
                                    <strong>{g.title}</strong>
                                    <span className={`ra-badge ${g.team && g.team.size && g.team.members.length >= g.team.size ? "ok" : ""}`}>{g.team ? `${g.team.members.length}${g.team.size ? ` of ${g.team.size}` : ""} members` : g.list.length}</span>
                                    {att && g.team && <button type="button" className={`ra-present${all ? " is-on" : ""}`} onClick={() => void markPresent(id, ids, !all)}>{all ? "✓ Team checked in" : "Check in team"}</button>}
                                  </td></tr>}
                                  {g.list.map(p => <tr key={p._id} className={att && here[p._id] ? "is-present" : ""}>
                                    <td className="ra-muted">{++n}</td>
                                    <td><strong>{p.fullName}</strong><span className="ra-id">{p.registrationId || "No ID"}</span></td>
                                    <td className="ra-muted">{p.college}</td>
                                    <td className="ra-nowrap">{p.mobile ? <a href={`tel:${p.mobile}`}>{p.mobile}</a> : "—"}</td>
                                    <td>{att ? <span className={`ra-badge ${here[p._id] ? "ok" : ""}`}>{here[p._id] ? "Present" : "Not yet"}</span>
                                      : <><span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span>{here[p._id] && <span className="ra-badge ok">Present</span>}</>}</td>
                                    {att && <td>{presentBtn(p)}</td>}
                                  </tr>)}
                                </tbody>;
                              })}
                            </table>
                            {!groups.length && <p className="ra-muted">Nobody matches{evQuery[id] ? ` “${evQuery[id]}”` : ""}.</p>}
                            </div>;
                          })()}
                          {tab === "teams" && (() => {
                            const max = rules[id]?.max || 0;
                            const colleges = Array.from(s.solo.reduce((m, p) => m.set(p.college || "—", (m.get(p.college || "—") || 0) + 1), new Map<string, number>())).sort((a, b) => b[1] - a[1]);
                            const col = pickCollege[id] || "";
                            const shown = solos.filter(p => !col || (p.college || "—") === col);
                            const pickedP = picked.map(pid => s.solo.find(p => p._id === pid)!).filter(Boolean);
                            const rest = shown.filter(p => !picked.includes(p._id));
                            const pickByIds = () => {
                              const tokens = (idsDraft[id] || "").split(/[\s,;]+/).map(t => t.trim().toLowerCase()).filter(Boolean);
                              if (!tokens.length) return;
                              const found: string[] = [], inTeam: string[] = [], missing: string[] = [];
                              for (const t of tokens) {
                                const solo = s.solo.find(p => p.registrationId?.toLowerCase() === t);
                                if (solo) { found.push(solo._id); continue; }
                                const tm = s.teams.find(tt => tt.members.some(p => p.registrationId?.toLowerCase() === t));
                                (tm ? inTeam : missing).push(tm ? `${t.toUpperCase()} (in ${tm.name})` : t.toUpperCase());
                              }
                              setTeamPick(tp => ({ ...tp, [id]: Array.from(new Set([...(tp[id] || []), ...found])) }));
                              setIdsNote(n => ({ ...n, [id]: [found.length ? `Selected ${found.length}.` : "", inTeam.length ? `Already in a team: ${inTeam.join(", ")}.` : "", missing.length ? `Not registered for this event: ${missing.join(", ")}.` : ""].filter(Boolean).join(" ") }));
                              setIdsDraft(d => ({ ...d, [id]: "" }));
                            };
                            const row = (p: Participant) => {
                              const on = picked.includes(p._id);
                              return <tr key={p._id} className={`ra-pick-tr${on ? " is-on" : ""}`} onClick={() => togglePick(p._id)}>
                                <td><input type="checkbox" checked={on} aria-label={`Select ${p.fullName}`} onClick={e => e.stopPropagation()} onChange={() => togglePick(p._id)} /></td>
                                <td><strong>{p.fullName}</strong></td>
                                <td className="ra-nowrap">{p.registrationId || "No ID"}</td>
                                <td className="ra-muted">{p.college}</td>
                                <td>{paid(p) ? <span className="ra-badge ok">Paid</span> : <span className="ra-badge">Unpaid</span>}</td>
                              </tr>;
                            };
                            const pickTable = (list: Participant[]) => <div className="ra-table-wrap"><table className="ra-table ra-ev-table ra-pick-table">
                              <thead><tr><th aria-label="Select"></th><th>Student</th><th>Login ID</th><th>College</th><th>Payment</th></tr></thead>
                              <tbody>{list.map(row)}</tbody></table></div>;
                            return <div className="ra-ev-people">
                              <section className="ra-team-card ra-pick-ids">
                                <div className="ra-team-head"><strong>Fastest: type their login IDs</strong></div>
                                <p className="ra-muted">Ask the students for their login IDs (e.g. GV1-1023) and type or paste them all here, separated by spaces or commas.</p>
                                <div className="ra-pick-ids-row">
                                  <input value={idsDraft[id] || ""} placeholder="e.g. GV1-1023, GV1-1188, GV1-1201" onChange={e => setIdsDraft(d => ({ ...d, [id]: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); pickByIds(); } }} />
                                  <button type="button" className="ra-primary" onClick={pickByIds}>Select these</button>
                                </div>
                                {idsNote[id] && <p className="ra-tip">{idsNote[id]}</p>}
                              </section>

                              {s.solo.length > 0 && <section className="ra-team-card ra-solo-card">
                                <div className="ra-team-head">
                                  <strong>{pairing ? "Solo, to pair into teams" : "Without a team"}</strong>
                                  <span className="ra-badge">{shown.length}{shown.length !== s.solo.length ? ` of ${s.solo.length}` : ""}</span>
                                </div>
                                <div className="ra-pick-filters">
                                  <label>College<select value={col} onChange={e => setPickCollege(c => ({ ...c, [id]: e.target.value }))}>
                                    <option value="">All colleges</option>
                                    {colleges.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
                                  </select></label>
                                  {max > 0 && rest.length > 0 && rest.length + picked.length <= max && <button type="button" onClick={() => setTeamPick(tp => ({ ...tp, [id]: [...picked, ...rest.map(p => p._id)] }))}>Select all {rest.length} shown</button>}
                                </div>
                                <p className="ra-muted">Tip: search or pick a college to narrow the list — students from the same college usually team up. Tap anywhere on a row to select it.</p>
                                {pickedP.length > 0 && <><div className="ra-section-title">Selected</div>{pickTable(pickedP)}</>}
                                {rest.length > 0 && pickedP.length > 0 && <div className="ra-section-title">Everyone else</div>}
                                {rest.length > 0 && pickTable(rest)}
                                {!shown.length && <p className="ra-muted">Nobody matches.</p>}
                              </section>}
                              {!s.solo.length && <p className="ra-muted">Everyone is in a team.</p>}

                              {s.teams.length > 0 && <details className="ra-team-card ra-teams-existing" open={!!q && teams.length > 0 && teams.length <= 5}>
                                <summary><strong>Existing teams</strong> <span className="ra-badge">{q ? `${teams.length} match` : s.teams.length}</span> <span className="ra-muted">— tap to see members or remove someone</span></summary>
                                <div className="ra-table-wrap"><table className="ra-table ra-ev-table">
                                  <thead><tr><th>Team</th><th>Size</th><th>Members</th><th></th></tr></thead>
                                  <tbody>{teams.map(t => <tr key={t.name}>
                                    <td><strong>{t.name}</strong>{t.requests.length > 0 && <span className="ra-id">Asked to join: {t.requests.map(p => p.fullName).join(", ")}</span>}</td>
                                    <td><span className={`ra-badge ${t.size && t.members.length >= t.size ? "ok" : ""}`}>{t.members.length}{t.size ? ` of ${t.size}` : ""}</span></td>
                                    <td><ul className="ra-team-mini-list">{t.members.map(p => <li key={p._id}><span>{p.fullName} <span className="ra-muted">{p.registrationId}</span></span>
                                      <button type="button" className="ra-team-remove" disabled={teamWorking} onClick={() => void removeFromTeam(id, p, t.name)}>Remove</button></li>)}</ul></td>
                                    <td><button type="button" className="ra-link-button" onClick={() => setTeamNameDraft(d => ({ ...d, [id]: t.name }))}>Add selected here</button></td>
                                  </tr>)}</tbody>
                                </table></div>
                              </details>}

                              {picked.length > 0 && <div className="ra-team-bar">
                                <div className="ra-team-chips">{pickedP.map(p => <button type="button" key={p._id} className="ra-chip-x" title="Remove from selection" onClick={() => togglePick(p._id)}>{p.fullName.split(" ")[0]} ×</button>)}</div>
                                <input value={nameDraft} maxLength={100} placeholder="Team name (new, or an existing team)" list={`teams-${id}`} onChange={e => setTeamNameDraft(t => ({ ...t, [id]: e.target.value }))} />
                                <datalist id={`teams-${id}`}>{s.teams.map(t => <option key={t.name} value={t.name} />)}</datalist>
                                <button type="button" disabled={teamWorking || !nameDraft.trim()} onClick={() => void makeTeam(id)}>{teamWorking ? "Saving…" : target ? `Add ${picked.length} to "${target.name}"` : `Make team of ${picked.length}`}</button>
                                <button type="button" className="ra-link-button" onClick={() => setTeamPick(tp => ({ ...tp, [id]: [] }))}>Clear</button>
                                {(target ? target.members.length + picked.length : picked.length) > max && max > 0 && <small className="ra-warn">Over the limit of {max} members</small>}
                              </div>}
                            </div>;
                          })()}
                        </>;
                      })()}
                    </details>
                  );
                })}
              </>
            )}

            {section === "analytics" && allowed("analytics") && (
              <>
                {analyticsMessage && <p role="alert">{analyticsMessage}</p>}
                {!analytics && !analyticsMessage && <p>Loading analytics…</p>}
                {analytics && <div className="registration-admin-overview">
                  <Bars title="Registrations by day" rows={analytics.registrationsByDay.map(d => ({ name: d.date, value: d.value }))} />
                  <Bars title="Degree programmes" rows={analytics.degree} />
                  <Bars title="Gender breakdown" rows={analytics.gender} />
                  <Bars title="Top branches" rows={analytics.branches} />
                </div>}
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function PersonRows({ p, open, onToggle, events, busy, onDelete, onChangeEmail, confirming, onConfirmPayment, payNote }: {
  p: Participant; open: boolean; onToggle: () => void; events: Record<string, string>; busy: boolean; onDelete: () => void; onChangeEmail: () => void;
  confirming: boolean; onConfirmPayment: () => void; payNote?: { text: string; ok: boolean };
}) {
  const confirmButton = pendingPay(p) && <button type="button" className="ra-confirm-pay" disabled={busy || confirming}
    title="Checks Razorpay and marks this payment paid only if Razorpay captured the full fee"
    onClick={e => { e.stopPropagation(); onConfirmPayment(); }}>{confirming ? "Checking…" : "Confirm payment"}</button>;
  return <>
    <tr className={`ra-row${open ? " open" : ""}`} onClick={onToggle} tabIndex={0} aria-expanded={open}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}>
      <td><strong>{p.fullName}</strong></td><td>{p.registrationId || "—"}</td><td>{p.college}</td><td>{p.degree || "—"}</td>
      <td>{p.mobile}</td><td><span className={`ra-badge ${paid(p) ? "ok" : ""}`}>{paymentLabel(p)}</span>
        {p.payment?.transactionId && <><br /><small className="ra-muted ra-txn" title="Razorpay transaction ID">{p.payment.transactionId}</small></>}
        {confirmButton && <><br />{confirmButton}</>}
        {payNote && <small className={`ra-pay-note${payNote.ok ? " ok" : ""}`} role="status">{payNote.text}</small>}</td>
      <td>{p.collegeId
        ? <a href={idCardUrl(p)} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>View</a>
        : <span className="ra-muted">—</span>}</td>
      <td>{wantsRoom(p) ? <span className={`ra-badge ${accBadge(accStatus(p))}`}>{accLabel(accStatus(p))}</span> : <span className="ra-muted">—</span>}</td>
      <td>{p.events?.length || 0}</td><td className="ra-when">{day(p.createdAt)}<br /><small className="ra-muted">{clock(p.createdAt)}</small></td>
    </tr>
    {open && <tr className="ra-detail"><td colSpan={10}>
      <dl className="registration-admin-member-fields">
        {[["Email", p.email], ["WhatsApp", p.whatsapp], ["Gender", p.gender], ["Branch", p.branch]]
          .filter(([, v]) => v).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        {paid(p) && <div><dt>Payment</dt><dd>
          {methodLabel(p) || "Paid"}{p.payment?.amount ? ` · ₹${p.payment.amount}` : ""}{p.payment?.paidAt ? ` · ${new Date(p.payment.paidAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}
          {p.payment?.receipt ? <><br /><span className="ra-muted">Receipt {p.payment.receipt}</span></> : null}
        </dd></div>}
        {p.payment?.transactionId && <div><dt>Razorpay transaction ID</dt><dd><code className="ra-txn">{p.payment.transactionId}</code>{" "}
          <button type="button" className="ra-copy" onClick={() => void navigator.clipboard?.writeText(p.payment!.transactionId)}>Copy</button></dd></div>}
        {p.payment?.orderId && <div><dt>Razorpay order ID</dt><dd><code className="ra-txn">{p.payment.orderId}</code></dd></div>}
        {pendingPay(p) && <div><dt>Payment</dt><dd>Started on Razorpay but not confirmed on the site (the checkout window may have been closed). {confirmButton}
          {payNote && <small className={`ra-pay-note${payNote.ok ? " ok" : ""}`} role="status">{payNote.text}</small>}</dd></div>}
        <div><dt>Accommodation</dt><dd>{accLabel(accStatus(p))}{p.accommodation?.location ? ` · ${p.accommodation.location}` : ""}</dd></div>
        <div><dt>College ID card</dt><dd>{p.collegeId
          ? <a href={idCardUrl(p)} target="_blank" rel="noopener noreferrer">Open {p.collegeId.type === "application/pdf" ? "PDF" : "image"}</a>
          : "Not uploaded yet (it is uploaded at the payment step)"}</dd></div>
        <div><dt>Events</dt><dd>{p.events?.length ? p.events.map(id => {
          const t = teamFor(p, id);
          return `${events[id] || id}${t ? ` (team ${t.teamName})` : ""}`;
        }).join(", ") : "None yet"}</dd></div>
      </dl>
      <PersonEmail p={p} />
      <div className="ra-person-actions">
        <button type="button" disabled={busy} onClick={onChangeEmail}>Change email and resend login</button>
        <button type="button" className="admin-danger" disabled={busy} onClick={onDelete}>Delete participant</button>
      </div>
    </td></tr>}
  </>;
}

// Sender name and role for the email sign-off, remembered in this browser.
function useSignature(): [{ name: string; role: string }, (next: { name: string; role: string }) => void] {
  const [sign, setSignState] = useState({ name: "", role: "" });
  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem("gv_mail_sign") || "null"); if (saved) setSignState({ name: String(saved.name || ""), role: String(saved.role || "") }); } catch { /* ignore */ }
  }, []);
  const setSign = (next: { name: string; role: string }) => {
    setSignState(next);
    try { localStorage.setItem("gv_mail_sign", JSON.stringify(next)); } catch { /* ignore */ }
  };
  return [sign, setSign];
}

// Sends one email to a single participant (same mail service and signature as the email centre).
function PersonEmail({ p }: { p: Participant }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [job, setJob] = useState<EmailJob | null>(null);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  const [sign, setSign] = useSignature();
  const [files, setFiles] = useState<EmailAttachment[]>([]);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!job || job.status !== "sending") return;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/registrations/email?job=${encodeURIComponent(job.id)}`);
        const result = await response.json().catch(() => ({}));
        if (!response.ok) { setJob({ ...job, status: "failed" }); return; }
        setJob(result.job);
        if (result.job.status === "done" && result.job.sent > 0) { setSubject(""); setBody(""); setFiles([]); }
      } catch { setJob({ ...job }); }
    }, 1500);
    return () => clearTimeout(timer);
  }, [job]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const s = subject.trim(), m = body.trim();
    if (!s || !m) return;
    if (!window.confirm(`Send "${s}" to ${p.fullName} (${p.email})?`)) return;
    setSending(true); setNote(""); setJob(null);
    try {
      const response = await fetch("/api/registrations/email", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [p._id], subject: s, message: m, signName: sign.name, signRole: sign.role, attachments: files })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote(result.error || "Could not send the email."); return; }
      setJob(result.job);
    } catch {
      setNote("Could not reach the server. Check before sending again.");
    } finally {
      setSending(false);
    }
  }

  const status = job?.status === "sending" ? "Sending…"
    : job?.status === "done" ? (job.sent > 0 ? `Email sent to ${p.email}.` : `The email to ${p.email} could not be delivered.${job.errors?.[0] ? ` Reason: ${job.errors[0].replace(`${p.email}: `, "")}` : ""}`)
    : job?.status === "failed" ? "Could not confirm whether the email was sent." : note;

  if (!open) return <div className="ra-person-mail">
    <button type="button" onClick={() => setOpen(true)}>Email {p.fullName.split(" ")[0] || "participant"}</button>
    {status && <span className="ra-muted" role="status"> {status}</span>}
  </div>;
  return <form className="ra-mail-compose ra-person-mail" onSubmit={send}>
    <p className="ra-muted">To {p.fullName} &lt;{p.email}&gt;. It starts with “Dear {p.fullName},” and ends with your sign-off, the Symbiotek logo and council line.</p>
    <label>Subject<input value={subject} maxLength={200} required onChange={e => setSubject(e.target.value)} /></label>
    <label>Message<textarea ref={bodyRef} value={body} maxLength={10000} required rows={6} onChange={e => setBody(e.target.value)} /></label>
    <PlaceholderBar onInsert={token => insertToken(bodyRef.current, body, setBody, token)} />
    <AttachmentPicker files={files} setFiles={setFiles} />
    <div className="ra-sign">
      <label>Your name<input value={sign.name} maxLength={80} onChange={e => setSign({ ...sign, name: e.target.value })} placeholder="e.g. Ravi Kumawat" /></label>
      <label>Your role<input value={sign.role} maxLength={80} onChange={e => setSign({ ...sign, role: e.target.value })} placeholder="e.g. Overall Coordinator Genvision'27" /></label>
    </div>
    <EmailPreview people={[p]} subject={subject} message={body} sign={sign} attachments={files} />
    <div className="ra-person-mail-actions">
      <button type="submit" disabled={sending || job?.status === "sending" || !subject.trim() || !body.trim()}>{sending || job?.status === "sending" ? "Sending…" : "Send email"}</button>
      <button type="button" onClick={() => { setOpen(false); }}>Close</button>
      {status && <span className="ra-muted" role="status">{status}</span>}
    </div>
  </form>;
}

// ---- Email extras: placeholders, attachments (as download links) and preview ----
const PLACEHOLDERS: [string, string][] = [
  ["name", "Full name"], ["firstName", "First name"], ["loginId", "Login ID"], ["college", "College"],
  ["events", "Events they are registered for, with team names"], ["teams", "Team names"], ["payment", "Payment status"],
  ["accommodation", "Accommodation status"], ["room", "Hostel and room, if allotted"]
];

// Inserts a placeholder where the cursor is in the message box.
function insertToken(box: HTMLTextAreaElement | null, value: string, setValue: (v: string) => void, token: string) {
  const start = box?.selectionStart ?? value.length, end = box?.selectionEnd ?? value.length;
  setValue(value.slice(0, start) + token + value.slice(end));
  requestAnimationFrame(() => { if (box) { box.focus(); box.setSelectionRange(start + token.length, start + token.length); } });
}

function PlaceholderBar({ onInsert }: { onInsert: (token: string) => void }) {
  return <div className="ra-placeholders">
    <span className="ra-muted">Insert each person's:</span>
    {PLACEHOLDERS.map(([key, label]) => <button type="button" key={key} title={label} onClick={() => onInsert(`{${key}}`)}>{`{${key}}`}</button>)}
  </div>;
}

function AttachmentPicker({ files, setFiles }: { files: EmailAttachment[]; setFiles: (next: EmailAttachment[]) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setError("Files must be 10 MB or smaller."); return; }
    setUploading(true); setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/registrations/email/attachment", { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error || "The file could not be uploaded."); return; }
      setFiles([...files, result.attachment]);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setUploading(false);
    }
  }
  return <div className="ra-attach">
    <label className="ra-attach-button">
      {uploading ? "Uploading…" : "Attach file"}
      <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pick} disabled={uploading || files.length >= 5} hidden />
    </label>
    <span className="ra-muted">PDF or image, up to 10 MB each, at most 5. Sent as download links.</span>
    {files.length > 0 && <ul>{files.map((f, i) => <li key={f.url}>
      <a href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a>
      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>
    </li>)}</ul>}
    {error && <p className="ra-pay-note" role="alert">{error}</p>}
  </div>;
}

function EmailPreview({ people, subject, message, sign, attachments }: {
  people: Participant[]; subject: string; message: string; sign: { name: string; role: string }; attachments: EmailAttachment[];
}) {
  const [who, setWho] = useState("");
  const [preview, setPreview] = useState<{ to: string; subject: string; html: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const id = people.some(p => p._id === who) ? who : people[0]?._id || "";
  async function show() {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/registrations/email/preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, subject, message, signName: sign.name, signRole: sign.role, attachments })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setPreview(null); setError(result.error || "Could not prepare the preview."); return; }
      setPreview(result);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }
  return <div className="ra-preview">
    <div className="ra-preview-bar">
      {people.length > 1 && <label>Preview as<select value={id} onChange={e => { setWho(e.target.value); setPreview(null); }}>
        {people.slice(0, 500).map(p => <option key={p._id} value={p._id}>{p.fullName}</option>)}
      </select></label>}
      <button type="button" onClick={show} disabled={!id || !subject.trim() || !message.trim() || loading}>{loading ? "Preparing…" : preview ? "Refresh preview" : "Preview email"}</button>
      {preview && <button type="button" onClick={() => setPreview(null)}>Hide preview</button>}
    </div>
    {error && <p className="ra-pay-note" role="alert">{error}</p>}
    {preview && <div className="ra-preview-box">
      <p><strong>To:</strong> {preview.to}<br /><strong>Subject:</strong> {preview.subject}</p>
      <iframe title="Email preview" sandbox="" srcDoc={`<base target="_blank"><div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#222">${preview.html}</div>`} />
    </div>}
  </div>;
}

// Email log: what the mail service (Brevo) did with each email in the last few days.
const LOG_LABELS: Record<string, [string, string]> = {
  requests: ["Sent", "neutral"], deferred: ["Delayed", "warn"], delivered: ["Delivered", "ok"], opened: ["Opened", "ok"], loadedByProxy: ["Opened", "ok"],
  clicks: ["Clicked", "ok"], unsubscribed: ["Unsubscribed", "warn"], softBounces: ["Soft bounce", "bad"], hardBounces: ["Bounced", "bad"],
  bounces: ["Bounced", "bad"], invalid: ["Invalid address", "bad"], blocked: ["Blocked", "bad"], spam: ["Marked spam", "bad"], error: ["Error", "bad"]
};
const logWhen = (value: string) => new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

function EmailLog({ participants }: { participants: Participant[] }) {
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState<EmailLogRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const names = useMemo(() => new Map(participants.map(p => [p.email.toLowerCase(), p.fullName])), [participants]);

  async function load(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ days: String(days), ...(search.includes("@") && { email: search.trim() }) });
      const response = await fetch(`/api/registrations/email-log?${query}`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error || "Could not load the email log."); return; }
      setRows(result.rows || []);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }

  const q = search.trim().toLowerCase();
  const shown = (rows || []).filter(r => {
    const [, tone] = LOG_LABELS[r.status] || ["", ""];
    const matches = !q || r.email.toLowerCase().includes(q) || (r.subject || "").toLowerCase().includes(q) || (names.get(r.email.toLowerCase()) || "").toLowerCase().includes(q);
    return matches && (status === "all" || (status === "problem" ? tone === "bad" || tone === "warn" : tone !== "bad"));
  });

  return <section className="registration-admin-entry ra-email-log">
    <div className="ra-head"><h3>Email log</h3>{rows && <span className="ra-muted">{shown.length} of {rows.length} emails</span>}</div>
    <p className="ra-muted">What the mail service did with each email the sites sent (welcome, password reset, single and mass emails). Emails the mail service refused outright, such as when the mail settings were wrong, do not appear here.</p>
    <form className="ra-filters" onSubmit={load}>
      <label className="ra-grow">Search<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, email or subject" /></label>
      <label>Period<select value={days} onChange={e => setDays(Number(e.target.value))}>
        <option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
      </select></label>
      <label>Status<select value={status} onChange={e => setStatus(e.target.value)}>
        <option value="all">All</option><option value="ok">Sent or delivered</option><option value="problem">Problems only</option>
      </select></label>
      <button type="submit" disabled={loading}>{loading ? "Loading…" : rows ? "Refresh" : "Load email log"}</button>
    </form>
    {error && <p role="alert" className="ra-muted">{error}</p>}
    {rows && !shown.length && <p className="ra-muted">No emails match.</p>}
    {shown.length > 0 && <div className="ra-table-wrap"><table className="ra-table">
      <thead><tr><th>Sent</th><th>To</th><th>Subject</th><th>Status</th></tr></thead>
      <tbody>{shown.map(r => {
        const [label, tone] = LOG_LABELS[r.status] || [r.status, ""];
        const name = names.get(r.email.toLowerCase());
        return <tr key={r.messageId}>
          <td className="ra-when">{logWhen(r.sentAt)}</td>
          <td>{name ? <><strong>{name}</strong><br /><small className="ra-muted">{r.email}</small></> : r.email}</td>
          <td>{r.subject || <span className="ra-muted">—</span>}</td>
          <td><span className={`ra-badge ${tone}`}>{label}</span>{r.reason && <><br /><small className="ra-muted">{r.reason}</small></>}</td>
        </tr>;
      })}</tbody>
    </table></div>}
  </section>;
}

const ANNOUNCEMENT_CATEGORIES = ["General", "Important", "Registration", "Event Update", "Schedule"];
const REGISTER_LINK = "https://genvision-registration.onrender.com/";
type AnnouncementDraft = { title: string; description: string; category: string; publishDate: string; pinned: boolean; linkLabel: string; linkUrl: string };
const toLocalInput = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const emptyDraft = (): AnnouncementDraft => ({ title: "", description: "", category: "General", publishDate: toLocalInput(), pinned: false, linkLabel: "", linkUrl: "" });

// Announcements shown on the main site's home page. Same records as the main admin's Announcements tab.
function AnnouncementsAdmin() {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [draft, setDraft] = useState<AnnouncementDraft>(emptyDraft);
  const [editing, setEditing] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

  async function load() {
    setWorking("load");
    try {
      const response = await fetch("/api/registrations/announcements", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not load announcements.", ok: false }); return; }
      setItems(result.announcements || []);
    } catch {
      setNote({ text: "Could not reach the server.", ok: false });
    } finally {
      setWorking(null);
    }
  }
  useEffect(() => { void load(); }, []);

  const set = <K extends keyof AnnouncementDraft>(key: K, value: AnnouncementDraft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const reset = () => { setDraft(emptyDraft()); setEditing(null); };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking("save"); setNote(null);
    try {
      const response = await fetch(`/api/registrations/announcements${editing ? `/${editing}` : ""}`, {
        method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, publishDate: new Date(draft.publishDate).toISOString() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not save the announcement.", ok: false }); return; }
      setNote({ text: editing ? "Announcement updated." : "Announcement published.", ok: true });
      reset();
      await load();
    } catch {
      setNote({ text: "Could not reach the server.", ok: false });
    } finally {
      setWorking(null);
    }
  }

  function edit(a: Announcement) {
    setEditing(a._id); setNote(null);
    setDraft({ title: a.title, description: a.description, category: a.category || "General", publishDate: toLocalInput(a.publishDate), pinned: !!a.pinned, linkLabel: a.linkLabel || "", linkUrl: a.linkUrl || "" });
  }

  async function remove(a: Announcement) {
    if (!window.confirm(`Delete the announcement "${a.title}"? This cannot be undone.`)) return;
    setWorking(a._id); setNote(null);
    try {
      const response = await fetch(`/api/registrations/announcements/${a._id}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not delete the announcement.", ok: false }); return; }
      if (editing === a._id) reset();
      setNote({ text: "Announcement deleted.", ok: true });
      await load();
    } catch {
      setNote({ text: "Could not reach the server.", ok: false });
    } finally {
      setWorking(null);
    }
  }

  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const scheduled = (iso: string) => new Date(iso).getTime() > Date.now();

  return <>
    <form className="registration-admin-entry ra-announce-form" onSubmit={save}>
      <div className="ra-head"><h3>{editing ? "Edit announcement" : "New announcement"}</h3>{editing && <button type="button" onClick={reset}>Cancel edit</button>}</div>
      <p className="ra-muted">Announcements appear on the main site&apos;s home page. Pinned ones show first.</p>
      <label>Title<input value={draft.title} onChange={e => set("title", e.target.value)} maxLength={200} required /></label>
      <label>Message<textarea value={draft.description} onChange={e => set("description", e.target.value)} rows={4} maxLength={4000} required /></label>
      <div className="ra-announce-row">
        <label>Category<select value={draft.category} onChange={e => set("category", e.target.value)}>
          {ANNOUNCEMENT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select></label>
        <label>Publish on<input type="datetime-local" value={draft.publishDate} onChange={e => set("publishDate", e.target.value)} required /></label>
      </div>
      <div className="ra-announce-row">
        <label>Button text (optional)<input value={draft.linkLabel} onChange={e => set("linkLabel", e.target.value)} maxLength={60} placeholder="e.g. Register now" /></label>
        <label>Button link (optional)<input value={draft.linkUrl} onChange={e => set("linkUrl", e.target.value)} placeholder="https://… or /events" /></label>
      </div>
      <button type="button" className="ra-link-button" onClick={() => setDraft(d => ({ ...d, linkUrl: REGISTER_LINK, linkLabel: d.linkLabel || "Register now" }))}>Use the registration link</button>
      <label className="ra-check"><input type="checkbox" checked={draft.pinned} onChange={e => set("pinned", e.target.checked)} /> Pin to the top</label>
      <div className="ra-announce-actions">
        <button type="submit" disabled={working === "save"}>{working === "save" ? "Saving…" : editing ? "Save changes" : "Publish announcement"}</button>
        {note && <span role="status" className={note.ok ? "ra-ok" : "ra-error"}>{note.text}</span>}
      </div>
    </form>

    <section className="registration-admin-entry">
      <div className="ra-head"><h3>Announcements</h3>{items && <span className="ra-muted">{items.length}</span>}</div>
      {!items && <p className="ra-muted">{working === "load" ? "Loading…" : "Not loaded."}</p>}
      {items && !items.length && <p className="ra-muted">No announcements yet.</p>}
      {items && items.length > 0 && <ul className="ra-announce-list">
        {items.map(a => <li key={a._id} className={editing === a._id ? "editing" : ""}>
          <div>
            <strong>{a.title}</strong>
            <div className="ra-announce-meta">
              <span className="ra-badge neutral">{a.category || "General"}</span>
              {a.pinned && <span className="ra-badge ok">Pinned</span>}
              {scheduled(a.publishDate) && <span className="ra-badge warn">Scheduled</span>}
              <span className="ra-muted">{when(a.publishDate)}</span>
            </div>
            <p>{a.description}</p>
            {a.linkUrl && <p className="ra-muted">Button: {a.linkLabel || "Open link"} → <a href={a.linkUrl} target="_blank" rel="noreferrer">{a.linkUrl}</a></p>}
          </div>
          <div className="ra-announce-buttons">
            <button type="button" onClick={() => edit(a)} disabled={!!working}>Edit</button>
            <button type="button" className="ra-danger" onClick={() => remove(a)} disabled={!!working}>{working === a._id ? "Deleting…" : "Delete"}</button>
          </div>
        </li>)}
      </ul>}
    </section>
  </>;
}

const blankPlace = (kind: "stay" | "food"): NearbyPlace => ({ kind, name: "", address: "", distance: "", price: "", details: "", phone: "", link: "" });

// Places to stay and eat near IIT Bombay, shown on the main site's public "Stay & Food" page.
function NearbyAdmin() {
  const [data, setData] = useState<Nearby | null>(null);
  const [kind, setKind] = useState<"stay" | "food">("stay");
  const [dirty, setDirty] = useState(false);
  const [working, setWorking] = useState<"load" | "save" | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

  async function load() {
    setWorking("load");
    try {
      const response = await fetch("/api/registrations/nearby", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not load the places.", ok: false }); return; }
      setData(result.nearby); setDirty(false);
    } catch {
      setNote({ text: "Could not reach the server.", ok: false });
    } finally {
      setWorking(null);
    }
  }
  useEffect(() => { void load(); }, []);

  const update = (next: Nearby) => { setData(next); setDirty(true); setNote(null); };
  const items = data?.items || [];
  const shown = items.map((item, index) => ({ item, index })).filter(x => x.item.kind === kind);
  const setItem = (index: number, field: keyof NearbyPlace, value: string) => { if (data) update({ ...data, items: items.map((x, i) => i === index ? { ...x, [field]: value } : x) }); };
  const remove = (index: number) => { if (data && window.confirm(`Remove "${items[index].name || "this place"}" from the list?`)) update({ ...data, items: items.filter((_, i) => i !== index) }); };
  const move = (index: number, step: -1 | 1) => {
    if (!data) return;
    const pos = shown.findIndex(x => x.index === index);
    const other = shown[pos + step];
    if (!other) return;
    const next = [...items];
    [next[index], next[other.index]] = [next[other.index], next[index]];
    update({ ...data, items: next });
  };

  async function save() {
    if (!data) return;
    setWorking("save"); setNote(null);
    try {
      const response = await fetch("/api/registrations/nearby", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not save the places.", ok: false }); return; }
      setData(result.nearby); setDirty(false);
      setNote({ text: "Saved. The Stay & Food page now shows this list.", ok: true });
    } catch {
      setNote({ text: "Could not reach the server.", ok: false });
    } finally {
      setWorking(null);
    }
  }

  if (!data) return <section className="registration-admin-entry"><p className="ra-muted">{working === "load" ? "Loading…" : note?.text || "Not loaded."}</p></section>;

  return <>
    <section className="registration-admin-entry ra-nearby">
      <div className="ra-head"><h3>Stay &amp; Food page</h3><a href={`${PUBLIC_SITE}stay-food.html`} target="_blank" rel="noreferrer">Open the public page ↗</a></div>
      <p className="ra-muted">Everyone can see this page on the main site. Students awaiting payment, waitlisted or without a room also get a link to it.</p>
      <label>Page title<input value={data.title} onChange={e => update({ ...data, title: e.target.value })} maxLength={120} /></label>
      <label>Intro<textarea value={data.intro} onChange={e => update({ ...data, intro: e.target.value })} rows={3} maxLength={1000} /></label>
    </section>

    <section className="registration-admin-entry ra-nearby">
      <div className="ra-head">
        <div className="ra-nearby-kinds" role="group" aria-label="Stay or food">
          <button type="button" aria-pressed={kind === "stay"} onClick={() => setKind("stay")}>Places to stay ({items.filter(x => x.kind === "stay").length})</button>
          <button type="button" aria-pressed={kind === "food"} onClick={() => setKind("food")}>Places to eat ({items.filter(x => x.kind === "food").length})</button>
        </div>
        <button type="button" onClick={() => update({ ...data, items: [...items, blankPlace(kind)] })}>Add a place</button>
      </div>
      {!shown.length && <p className="ra-muted">No places yet.</p>}
      <ol className="ra-nearby-list">
        {shown.map(({ item, index }, pos) => <li key={index}>
          <div className="ra-nearby-grid">
            <label>Name<input value={item.name} onChange={e => setItem(index, "name", e.target.value)} maxLength={120} /></label>
            <label>Price level<input value={item.price} onChange={e => setItem(index, "price", e.target.value)} maxLength={60} placeholder="e.g. Budget (₹)" /></label>
            <label>Distance<input value={item.distance} onChange={e => setItem(index, "distance", e.target.value)} maxLength={80} placeholder="e.g. 5 min walk from the Main Gate" /></label>
            <label>Phone<input value={item.phone} onChange={e => setItem(index, "phone", e.target.value)} maxLength={40} /></label>
            <label className="ra-wide">Address<input value={item.address} onChange={e => setItem(index, "address", e.target.value)} maxLength={250} /></label>
            <label className="ra-wide">Details<textarea value={item.details} onChange={e => setItem(index, "details", e.target.value)} rows={2} maxLength={500} /></label>
            <label className="ra-wide">Website or booking link (optional)<input value={item.link} onChange={e => setItem(index, "link", e.target.value)} maxLength={500} placeholder="https://…" /></label>
          </div>
          <div className="ra-nearby-buttons">
            <button type="button" onClick={() => move(index, -1)} disabled={pos === 0} aria-label="Move up">↑</button>
            <button type="button" onClick={() => move(index, 1)} disabled={pos === shown.length - 1} aria-label="Move down">↓</button>
            <button type="button" className="ra-danger" onClick={() => remove(index)}>Remove</button>
          </div>
        </li>)}
      </ol>
    </section>

    <div className="ra-nearby-save">
      <button type="button" onClick={save} disabled={working === "save" || !dirty}>{working === "save" ? "Saving…" : "Save changes"}</button>
      {dirty && <span className="ra-muted">You have unsaved changes.</span>}
      {note && <span role="status" className={note.ok ? "ra-ok" : "ra-error"}>{note.text}</span>}
      {dirty && <button type="button" onClick={() => { if (window.confirm("Discard your unsaved changes?")) void load(); }}>Discard</button>}
    </div>
  </>;
}

// ---------- Users: registration admin accounts and what each can open (Tech only) ----------
type AdminAccount = { id: string; email: string; name: string; role: Role; eventId: string; active: boolean; lastLoginAt: string | null };
const ROLE_HELP: Record<Role, string> = {
  oc: "Overview, Analytics, Participants, Announcements",
  hospitality: "Accommodation",
  event: "One event: its registrations and teams",
  tech: "Everything, including Email, Stay & Food and Users"
};
const blankAccount = { email: "", name: "", role: "oc" as Role, eventId: "", password: "" };

function UsersAdmin({ events, selfEmail }: { events: Record<string, string>; selfEmail: string }) {
  const [users, setUsers] = useState<AdminAccount[] | null>(null);
  const [draft, setDraft] = useState(blankAccount);
  const [editing, setEditing] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const eventIds = Object.keys(events);

  async function load() {
    setWorking("load");
    try {
      const response = await fetch("/api/admin-users");
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not load accounts.", ok: false }); return; }
      setUsers(result.users || []);
    } catch { setNote({ text: "Could not reach the server.", ok: false }); }
    finally { setWorking(null); }
  }
  useEffect(() => { void load(); }, []);

  const set = (key: keyof typeof blankAccount, value: string) => setDraft(d => ({ ...d, [key]: value }));
  function reset() { setDraft(blankAccount); setEditing(null); }
  function edit(u: AdminAccount) { setEditing(u.id); setDraft({ email: u.email, name: u.name, role: u.role, eventId: u.eventId, password: "" }); setNote(null); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.role === "event" && !draft.eventId) { setNote({ text: "Choose the event this account manages.", ok: false }); return; }
    setWorking("save"); setNote(null);
    try {
      const body: Record<string, unknown> = { email: draft.email.trim(), name: draft.name.trim(), role: draft.role, eventId: draft.role === "event" ? draft.eventId : "" };
      if (draft.password) body.password = draft.password;
      const response = await fetch(editing ? `/api/admin-users/${editing}` : "/api/admin-users", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not save the account.", ok: false }); return; }
      setNote({ text: editing ? `Saved ${result.user.email}.` : `Account created for ${result.user.email}. Share the password with them yourself; no email is sent.`, ok: true });
      reset();
      await load();
    } catch { setNote({ text: "Could not reach the server.", ok: false }); }
    finally { setWorking(null); }
  }

  async function toggle(u: AdminAccount) {
    setWorking(u.id); setNote(null);
    try {
      const response = await fetch(`/api/admin-users/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !u.active }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not update the account.", ok: false }); return; }
      setNote({ text: `${u.email} ${u.active ? "can no longer sign in (within a minute)" : "can sign in again"}.`, ok: true });
      await load();
    } catch { setNote({ text: "Could not reach the server.", ok: false }); }
    finally { setWorking(null); }
  }

  async function remove(u: AdminAccount) {
    if (!window.confirm(`Delete the account ${u.email}? They will no longer be able to sign in. This cannot be undone.`)) return;
    setWorking(u.id); setNote(null);
    try {
      const response = await fetch(`/api/admin-users/${u.id}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNote({ text: result.error || "Could not delete the account.", ok: false }); return; }
      if (editing === u.id) reset();
      setNote({ text: `${u.email} deleted.`, ok: true });
      await load();
    } catch { setNote({ text: "Could not reach the server.", ok: false }); }
    finally { setWorking(null); }
  }

  // ---- several accounts at once: one line per account, "email, role, event" (event only for Event accounts) ----
  const [bulkText, setBulkText] = useState("");
  const [bulkPassword, setBulkPassword] = useState("");
  const [bulkLog, setBulkLog] = useState<string[]>([]);
  const slug = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
  function fillEvents() {
    // same address ending as the accounts already made (e.g. @genvision.in)
    const domain = users?.map(u => u.email.split("@")[1]).find(Boolean) || "genvision.in";
    const have = new Set((users || []).filter(u => u.role === "event").map(u => u.eventId));
    const taken = new Set((users || []).map(u => u.email));
    const lines = eventIds.filter(id => !have.has(id)).map(id => {
      let email = `${slug(events[id]) || "event"}@${domain}`, n = 2;
      while (taken.has(email)) email = `${slug(events[id])}${n++}@${domain}`;
      taken.add(email);
      return `${email}, event, ${events[id].trim()}`;
    });
    setBulkText(lines.join("\n"));
    setBulkLog(lines.length ? [] : ["Every event already has an account."]);
  }
  async function createAll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rows = bulkText.split("\n").map(l => l.trim()).filter(Boolean);
    if (!rows.length) return;
    if (bulkPassword.length < 8) { setBulkLog(["The password must be at least 8 characters."]); return; }
    setWorking("bulk"); const log: string[] = [];
    for (const row of rows) {
      const [email = "", roleText = "", ...rest] = row.split(",").map(x => x.trim());
      const role = (["oc", "hospitality", "event", "tech"] as Role[]).find(r => r === roleText.toLowerCase() || ROLE_NAME[r].toLowerCase() === roleText.toLowerCase());
      const eventText = rest.join(",").trim().toLowerCase();
      const eventId = role === "event" ? eventIds.find(id => id === eventText || events[id].trim().toLowerCase() === eventText) : "";
      if (!role) { log.push(`✗ ${email || row}: unknown role "${roleText}"`); continue; }
      if (role === "event" && !eventId) { log.push(`✗ ${email}: event "${rest.join(",")}" not found`); continue; }
      try {
        const response = await fetch("/api/admin-users", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, role, eventId: eventId || "", name: role === "event" ? `${events[eventId as string].trim()} team` : "", password: bulkPassword }) });
        const result = await response.json().catch(() => ({}));
        log.push(response.ok ? `✓ ${result.user.email} (${ROLE_NAME[role]}${eventId ? ` · ${events[eventId as string].trim()}` : ""})` : `✗ ${email}: ${result.error || "could not create"}`);
      } catch { log.push(`✗ ${email}: could not reach the server`); }
      setBulkLog([...log]);
    }
    setBulkPassword("");
    setBulkText(rows.filter((_, i) => log[i]?.startsWith("✗")).join("\n"));
    setWorking(null);
    await load();
  }

  const seen = (iso: string | null) => iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never";
  const groups: Role[] = ["tech", "oc", "hospitality", "event"];

  return <>
    <form className="registration-admin-entry ra-announce-form" onSubmit={save} autoComplete="off">
      <div className="ra-head"><h3>{editing ? "Edit account" : "New account"}</h3>{editing && <button type="button" onClick={reset}>Cancel edit</button>}</div>
      <p className="ra-muted">Each account sees only its own tabs. The main admin login set on the server is always Tech.</p>
      <div className="ra-announce-row">
        <label>Email<input type="email" value={draft.email} onChange={e => set("email", e.target.value)} required autoComplete="off" /></label>
        <label>Name (optional)<input value={draft.name} onChange={e => set("name", e.target.value)} maxLength={80} placeholder="e.g. Hospitality team" /></label>
      </div>
      <div className="ra-announce-row">
        <label>Role<select value={draft.role} onChange={e => set("role", e.target.value)}>
          {groups.map(r => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
        </select></label>
        {draft.role === "event"
          ? <label>Event<select value={draft.eventId} onChange={e => set("eventId", e.target.value)} required>
              <option value="">Choose an event…</option>
              {eventIds.map(id => <option key={id} value={id}>{events[id]}</option>)}
            </select></label>
          : <p className="ra-muted ra-role-help">Can open: {ROLE_HELP[draft.role]}</p>}
      </div>
      <label>{editing ? "New password (leave empty to keep the current one)" : "Password (at least 8 characters)"}
        <input type="password" value={draft.password} onChange={e => set("password", e.target.value)} minLength={editing ? undefined : 8} required={!editing} autoComplete="new-password" /></label>
      <div className="ra-announce-actions">
        <button type="submit" disabled={working === "save"}>{working === "save" ? "Saving…" : editing ? "Save changes" : "Create account"}</button>
        {note && <span role="status" className={note.ok ? "ra-ok" : "ra-error"}>{note.text}</span>}
      </div>
    </form>

    <form className="registration-admin-entry ra-announce-form" onSubmit={createAll} autoComplete="off">
      <div className="ra-head"><h3>Add several accounts</h3><button type="button" onClick={fillEvents} disabled={!users || !!working}>Fill one account per event</button></div>
      <p className="ra-muted">One account per line: <code>email, role, event</code>. Role is OC, Hospitality, Event or Tech; the event name is needed only for Event accounts. All of them get the password below.</p>
      <label>Accounts<textarea value={bulkText} onChange={e => setBulkText(e.target.value)} rows={Math.min(10, Math.max(3, bulkText.split("\n").length + 1))} placeholder={"quiz@genvision.in, event, Quiz\nlogistics@genvision.in, oc"} /></label>
      <label>Password for all of them (at least 8 characters)<input type="password" value={bulkPassword} onChange={e => setBulkPassword(e.target.value)} autoComplete="new-password" /></label>
      <div className="ra-announce-actions">
        <button type="submit" disabled={working === "bulk" || !bulkText.trim() || !bulkPassword}>{working === "bulk" ? "Creating…" : `Create ${bulkText.split("\n").filter(l => l.trim()).length || ""} accounts`}</button>
      </div>
      {bulkLog.length > 0 && <ul className="ra-bulk-log">{bulkLog.map((l, i) => <li key={i} className={l.startsWith("✗") ? "ra-error" : "ra-ok"}>{l}</li>)}</ul>}
    </form>

    <section className="registration-admin-entry">
      <div className="ra-head"><h3>Accounts</h3>{users && <span className="ra-muted">{users.length}</span>}</div>
      {!users && <p className="ra-muted">{working === "load" ? "Loading…" : "Not loaded."}</p>}
      {users && !users.length && <p className="ra-muted">No accounts yet. Only the main admin login can sign in.</p>}
      {users && users.length > 0 && <ul className="ra-announce-list">
        {users.map(u => <li key={u.id} className={editing === u.id ? "editing" : ""}>
          <div>
            <strong>{u.name || u.email}</strong>
            <div className="ra-announce-meta">
              <span className="ra-badge neutral">{ROLE_NAME[u.role]}</span>
              {u.role === "event" && <span className="ra-badge neutral">{events[u.eventId] || u.eventId}</span>}
              {!u.active && <span className="ra-badge warn">Switched off</span>}
              <span className="ra-muted">{u.email} · last sign-in {seen(u.lastLoginAt)}</span>
            </div>
            <p className="ra-muted">{u.role === "event" ? `Can open: ${events[u.eventId] || u.eventId}` : `Can open: ${ROLE_HELP[u.role]}`}</p>
          </div>
          <div className="ra-announce-buttons">
            <button type="button" onClick={() => edit(u)} disabled={!!working}>Edit</button>
            <button type="button" onClick={() => toggle(u)} disabled={!!working || u.email === selfEmail}>{u.active ? "Switch off" : "Switch on"}</button>
            <button type="button" className="ra-danger" onClick={() => remove(u)} disabled={!!working || u.email === selfEmail}>{working === u.id ? "Deleting…" : "Delete"}</button>
          </div>
        </li>)}
      </ul>}
    </section>
  </>;
}
