"use client";
import RegistrationForm from "@/components/RegistrationForm";
import { MAIN_SITE, PUBLIC_SITE } from "@/lib/site";

export default function Home() {
  return <main className="page-shell">
    <header className="topbar">
      <div className="brand">
        <a className="logo-secret-trigger" href={PUBLIC_SITE} aria-label="Genvision 2027 home">
          <img className="brand-logo" src="https://res.cloudinary.com/nlzahcrj/image/upload/w_320/v1796513057/genvision2027/hpmilqzmw0ipouybpvds.png" alt="Genvision logo" />
        </a>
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
