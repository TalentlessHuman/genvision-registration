"use client";
import { useEffect, useState } from "react";
import { MAIN_SITE, MAIN_PORTAL_API } from "@/lib/site";

declare global { interface Window { Razorpay?: any } }

export type Account = { loginId: string; temporaryPassword: string; fee: number; paymentToken: string };
type Props = { account: Account; name: string; email: string; mobile: string };

const goHome = () => window.location.assign(`${MAIN_SITE}/`);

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

export default function PaymentStep({ account, name, email, mobile }: Props) {
  const [fee, setFee] = useState<number>(account.fee);
  const [accommodation, setAccommodation] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [paid, setPaid] = useState(false);
  const auth = { "Content-Type": "application/json", Authorization: `Bearer ${account.paymentToken}` };

  useEffect(() => {
    fetch(`${MAIN_PORTAL_API}/config`).then(r => r.json()).then(c => { if (c?.fee) setFee(c.fee); }).catch(() => {});
  }, []);

  const pay = async () => {
    setBusy(true); setMessage("");
    try {
      const res = await fetch(`${MAIN_PORTAL_API}/payment/order`, { method: "POST", headers: auth, body: JSON.stringify({ accommodationRequested: accommodation, accommodationConsent: consent }) });
      const order = await res.json().catch(() => ({}));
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
            setTimeout(goHome, 2500);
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

  if (paid) return <section className="success-panel"><div className="success-icon">✓</div><div className="eyebrow">Payment received</div><h2>Thank <em>you!</em></h2><p>Your payment is confirmed. Taking you back to the Genvision site now. You can log in any time with your login ID to see your receipt.</p><button className="primary-btn" onClick={goHome}>Go to the Genvision site <span>↗</span></button></section>;

  return <section className="pay-panel">
    <div className="success-icon">✓</div>
    <div className="eyebrow">You're registered</div>
    <h2>One last step, <em>{name.trim().split(" ")[0]}</em></h2>
    <p className="pay-lead">Your account is ready. You can pay the ₹{fee} registration fee right now, or pay later from your dashboard.</p>
    <div className="cred-box">
      <div><small>Your login ID</small><strong>{account.loginId}</strong></div>
      <div><small>Temporary password</small><strong>{account.temporaryPassword}</strong></div>
      <p>We've also emailed these to {email}. Keep them safe, you'll use them to log in on the Genvision site.</p>
    </div>
    <label className="consent pay-check"><input type="checkbox" checked={accommodation} onChange={e => setAccommodation(e.target.checked)} /><span>I'd like accommodation (subject to availability and admin allotment).</span></label>
    <label className="consent pay-check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>I understand accommodation is subject to availability and no refund is provided if accommodation is unavailable.</span></label>
    {message && <div className="error-message">{message}</div>}
    <div className="pay-actions">
      <button className="primary-btn" disabled={busy || !consent} onClick={pay}>{busy ? "Please wait…" : `Pay ₹${fee} now`} <span>↗</span></button>
      <button className="secondary-btn" disabled={busy} onClick={goHome}>Pay later</button>
    </div>
    <p className="privacy-note">Payments are processed securely by Razorpay. Choosing "Pay later" takes you to the Genvision site, where you can log in and pay whenever you're ready.</p>
  </section>;
}
