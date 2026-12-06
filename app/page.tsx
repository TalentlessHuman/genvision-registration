"use client";
import { useRef } from "react";
import RegistrationForm from "@/components/RegistrationForm";
import { MAIN_SITE } from "@/lib/site";

export default function Home() {
  const logoClicks = useRef({ count: 0, firstClickAt: 0 });

  const handleLogoClick = () => {
    const now = Date.now();
    const clicks = logoClicks.current;
    if (!clicks.firstClickAt || now - clicks.firstClickAt > 3000) {
      clicks.count = 1;
      clicks.firstClickAt = now;
      return;
    }
    clicks.count += 1;
    if (clicks.count >= 5) {
      clicks.count = 0;
      clicks.firstClickAt = 0;
      window.location.assign("/admin");
    }
  };

  return <main className="page-shell">
    <header className="topbar">
      <div className="brand">
        <button className="logo-secret-trigger" type="button" onClick={handleLogoClick} aria-label="Genvision" title="Genvision">
          <img className="brand-logo" src="https://res.cloudinary.com/nlzahcrj/image/upload/w_320/v1796513057/genvision2027/hpmilqzmw0ipouybpvds.png" alt="Genvision logo" />
        </button>
        <span>Genvision 2027</span>
      </div>
      <a className="top-label" href={`${MAIN_SITE}/participant`}>Participant dashboard</a>
    </header>
    <section className="hero">
      <h1>Register for Genvision 2027</h1>
      <p>Everyone registers individually. After paying, you can sign up for events on your own or as a team from your dashboard.</p>
    </section>
    <RegistrationForm/>
    <footer className="footer"><span> </span><span> </span></footer>
  </main>;
}
