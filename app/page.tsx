"use client";
import RegistrationForm from "@/components/RegistrationForm";
import { MAIN_SITE, PUBLIC_SITE } from "@/lib/site";

export default function Home() {
  return <main className="page-shell reg-paper">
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
      <ul className="hero-perks" aria-label="What's included with registration">
        <li>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" /></svg>
          <span><b>Meals on both days</b>Breakfast, lunch and high tea</span>
        </li>
        <li>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6" /><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" /></svg>
          <span><b>Participation certificate</b>One combined certificate listing your events and any awards you win</span>
        </li>
      </ul>
    </section>
    <div className="clipboard"><i className="clip" aria-hidden="true"/><RegistrationForm/></div>
    <footer className="footer"><span> </span><span> </span></footer>
  </main>;
}
