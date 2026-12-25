"use client";
import { useEffect, useState } from "react";
import { MAIN_SITE, MAIN_PORTAL_API, PUBLIC_SITE } from "@/lib/site";

declare global { interface Window { Razorpay?: any } }

export type Account = { loginId: string; temporaryPassword: string; fee: number; paymentToken: string };
type Props = { account: Account; name: string; email: string; mobile: string; degree?: string; gender?: string };

// Class 11 and Class 12 (school) students are not offered accommodation.
export const isSchoolStudent = (degree?: string) => /^(class|std\.?|grade)?\s*1[12](th)?$/i.test(String(degree || "").trim());
export const schoolAccommodationMessage = "Accommodation is not available for Class 11 and Class 12 students.";

// Opens the participant dashboard on the main site, already logged in. The session token goes in the
// URL fragment (never sent to a server), and the dashboard removes it from the address bar on arrival.
function goHome(session?: string, paid = false) {
  const dashboard = new URL(`${MAIN_SITE}/participant`);
  const eventId = new URLSearchParams(window.location.search).get("event");
  if (eventId) dashboard.searchParams.set("event", eventId);
  if (session) dashboard.hash = new URLSearchParams({ gv_session: session, ...(paid && { paid: "1" }) }).toString();
  window.location.assign(dashboard);
}

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("We couldn't load the payment window. Please check your connection and try again."));
    document.body.appendChild(script);
  });
}

export default function PaymentStep({ account, name, email, mobile, degree, gender }: Props) {
  const school = isSchoolStudent(degree);
  const [fee, setFee] = useState<number>(account.fee);
  const [breakdown, setBreakdown] = useState<{ base: number; platform: number } | null>(null);
  const [detailsComplete, setDetailsComplete] = useState(false);
  const [accommodationRequested, setAccommodationRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [paid, setPaid] = useState(false);
  const [pausedNote, setPausedNote] = useState<string | null>(null);
  const [roomsFull, setRoomsFull] = useState(false);
  // Admins can close accommodation requests; then the form offers no room request at all.
  const [accClosedNote, setAccClosedNote] = useState<string | null>(null);
  const [waitlisted, setWaitlisted] = useState(false);
  const auth = { "Content-Type": "application/json", Authorization: `Bearer ${account.paymentToken}` };

  useEffect(() => {
    fetch(`${MAIN_PORTAL_API}/config`).then(r => r.json()).then(c => { if (c?.fee) setFee(c.fee); if (c?.baseFee) setBreakdown({ base: c.baseFee, platform: c.platformCharge || 0 }); setPausedNote(c?.paymentsPaused ? (c.paymentsPausedMessage || "Payments are paused right now. Please check back later.") : null); setRoomsFull(!!c?.accommodationFull?.[String(gender || "").trim().toLowerCase()]); setAccClosedNote(c?.accommodationClosed ? (c.accommodationClosedMessage || "We are not accepting new accommodation requests.") : null); }).catch(() => {});
  }, []);

  const saveDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("collegeId");
    if (!(file instanceof File) || file.size > 2 * 1024 * 1024) {
      setMessage("College ID Card must be 2 MB or smaller.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`${MAIN_PORTAL_API}/payment/details`, {
        method: "POST", headers: { Authorization: auth.Authorization }, body: form
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not save payment details.");
      setAccommodationRequested(form.get("accommodationRequested") === "yes");
      setWaitlisted(result.user?.accommodationStatus === "waitlisted");
      setDetailsComplete(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save payment details.");
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    setBusy(true); setMessage("");
    try {
      const res = await fetch(`${MAIN_PORTAL_API}/payment/order`, { method: "POST", headers: auth, body: "{}" });
      const order = await res.json().catch(() => ({}));
      if (order.paymentsPaused) setPausedNote(order.message || "Payments are paused right now. Please check back later.");
      if (!res.ok) throw new Error(order.message || "We couldn't start the payment. Please try again, or pay later from your dashboard.");
      await loadCheckout();
      const checkout = new window.Razorpay({
        key: order.keyId, amount: order.amount, currency: order.currency, order_id: order.orderId,
        name: "Genvision 2027", description: "Event registration",
        prefill: { name, email, contact: mobile }, theme: { color: "#2457d6" },
        modal: { ondismiss: () => { setBusy(false); setMessage("The payment window was closed. You can try again, or pay later from your dashboard."); } },
        handler: async (response: any) => {
          try {
            const v = await fetch(`${MAIN_PORTAL_API}/payment/verify`, { method: "POST", headers: auth, body: JSON.stringify(response) });
            const verified = await v.json().catch(() => ({}));
            if (!v.ok) throw new Error(verified.message || "Payment went through but we couldn't confirm it yet. Please check your dashboard shortly or contact the event team.");
            setPaid(true);
            setTimeout(() => goHome(account.paymentToken, true), 2500);
          } catch (err: any) {
            setMessage(err.message); setBusy(false);
          }
        }
      });
      checkout.on("payment.failed", (r: any) => { setBusy(false); setMessage(r?.error?.description || "That payment didn't go through. You can try again, or pay later from your dashboard."); });
      checkout.open();
    } catch (err: any) {
      setMessage(err instanceof TypeError ? "We couldn't reach the server. Please check your internet connection and try again." : err.message);
      setBusy(false);
    }
  };

  if (paid) return <section className="success-panel"><div className="rubber-stamp is-paid" aria-hidden="true">Paid<small>Genvision 2027</small></div><div className="success-icon">✓</div><div className="eyebrow">Payment received</div><h2>Thank <em>you!</em></h2><p>Your payment is confirmed. Taking you to your dashboard to register for events. You can log in any time with your login ID to see your receipt.</p><button className="primary-btn" onClick={() => goHome(account.paymentToken, true)}>Go to my dashboard <span>↗</span></button></section>;

  return <section className="pay-panel">
    <div className="rubber-stamp" aria-hidden="true">Registered<small>Genvision 2027</small></div>
    <div className="success-icon">✓</div>
    <div className="eyebrow">You're registered</div>
    <h2>One last step, <em>{name.trim().split(" ")[0]}</em></h2>
    <p className="pay-lead">Your account is ready. You can pay the ₹{fee} registration fee{breakdown && breakdown.platform > 0 ? ` (₹${breakdown.base} + ₹${breakdown.platform} platform charges)` : ""} right now, or pay later from your dashboard. The fee includes breakfast, lunch and high tea on both event days, and a participation certificate listing your events and any awards you win. The registration fee is non-refundable.</p>
    <div className="cred-box">
      <div><small>Your login ID</small><strong>{account.loginId}</strong></div>
      <div><small>Temporary password</small><strong>{account.temporaryPassword}</strong></div>
      <p>Save these credentials now. A welcome email has been queued for {email}.</p>
    </div>
    {message && <div className="error-message" role="alert">{message}</div>}
    {detailsComplete && accommodationRequested && (waitlisted
      ? <div className="paused-note" role="status"><strong>You're on the accommodation waitlist.</strong> Accommodation is currently full; we'll email you if a room becomes available. Accommodation is not guaranteed for waitlisted students. <a href={`${MAIN_SITE}/nearby`} target="_blank" rel="noreferrer">See places to stay and eat nearby</a>.</div>
      : roomsFull
        ? <div className="paused-note" role="status"><strong>Accommodation is currently full.</strong> If you pay now, your accommodation request will be put on the waitlist. Accommodation is not guaranteed for waitlisted students. <a href={`${MAIN_SITE}/nearby`} target="_blank" rel="noreferrer">See places to stay and eat nearby</a>.</div>
        : <p>Your accommodation request is considered only after you pay the registration fee.</p>)}
    {!detailsComplete ? (
      <form className="payment-details" onSubmit={saveDetails}>
        {school ? <>
          <input type="hidden" name="accommodationRequested" value="no" />
          <p className="field-hint">{schoolAccommodationMessage}</p>
        </> : accClosedNote ? <>
          <input type="hidden" name="accommodationRequested" value="no" />
          <div className="paused-note" role="status"><strong>Accommodation requests are closed.</strong> {accClosedNote} <a href={`${PUBLIC_SITE}stay-food.html`} target="_blank" rel="noreferrer">See places to stay and eat nearby</a>.</div>
        </> : <><label>Accommodation (only for outstation students, subject to availability)
          <select name="accommodationRequested" required>
            <option value="">Select Yes or No</option><option value="yes">Yes, I'm an outstation student and need accommodation</option><option value="no">No</option>
          </select>
        </label>
        <p className="field-hint">Accommodation is offered only to outstation students (studying outside Mumbai), subject to availability.</p>
        {roomsFull && <div className="paused-note" role="status"><strong>Accommodation is currently full.</strong> If you choose Yes, you'll be put on the waitlist and we'll email you if a room becomes available. Accommodation is not guaranteed for waitlisted students. <a href={`${MAIN_SITE}/nearby`} target="_blank" rel="noreferrer">See places to stay and eat nearby</a>.</div>}</>}
        <label>College ID Card
          <input name="collegeId" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required />
          <small>PDF, JPG, PNG or WebP, up to 2 MB.</small>
        </label>
        <button className="primary-btn" disabled={busy}>Continue to payment</button>
      </form>
    ) : <>
      {pausedNote && <div className="paused-note" role="status"><strong>Payments are paused.</strong> {pausedNote} Your registration is saved, and you can pay from your dashboard once payments reopen.</div>}
      <div className="pay-actions">
        {!pausedNote && <button className="primary-btn" disabled={busy} onClick={pay}>{busy ? "Please wait…" : `Pay ₹${fee} now`} <span>↗</span></button>}
        <button className={pausedNote ? "primary-btn" : "secondary-btn"} disabled={busy} onClick={() => goHome(account.paymentToken)}>{pausedNote ? "Go to my dashboard" : "Pay later"}</button>
      </div>
    </>}
    {detailsComplete && <p className="privacy-note">Payments are processed securely by Razorpay. Choosing "Pay later" takes you to your dashboard on the Genvision site, where you can pay whenever you're ready.</p>}
  </section>;
}
