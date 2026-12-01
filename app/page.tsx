"use client";
import { useRef } from "react";
import RegistrationForm from "@/components/RegistrationForm";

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
          <img className="brand-logo" src="/genvision-logo.png" alt="Genvision logo" />
        </button>
        <span>Genvision <b></b></span>
      </div>
      <span className="top-label">Registration</span>
    </header>
    <section className="hero"><div className="eyebrow"><span className="pulse"/> Registrations are open</div><h1>Let's get you<br/><em>on the list.</em></h1><p>It takes about two minutes. Everyone fills in their own form, so if you're coming with a team, just use the same team name as your friends and we'll take care of grouping you together.</p></section>
    <RegistrationForm/>
    <footer className="footer"><span> </span><span> </span></footer>
  </main>;
}
