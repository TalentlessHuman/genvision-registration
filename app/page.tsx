"use client";
import { useState } from "react";
import RegistrationForm from "@/components/RegistrationForm";
import { MAIN_SITE, PUBLIC_SITE } from "@/lib/site";

export default function Home() {
  // "Participant dashboard": the lab wall, an ID card drops in on its lanyard and is scanned, then the portal opens
  const [leaving,setLeaving]=useState(false);
  const toDashboard=(e:React.MouseEvent<HTMLAnchorElement>)=>{
    if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault(); const href=e.currentTarget.href; setLeaving(true); setTimeout(()=>window.location.assign(href),2200);
  };
  return <main className="page-shell reg-paper">
    {leaving && <div className="reg-leave" aria-hidden="true">
      <div className="reg-id"><div className="swing"><i className="strap"/><i className="clip"/>
        <div className="face"><div className="band"><b>Genvision 2027</b><span>Delegate</span></div>
          <div className="photo"><svg viewBox="0 0 64 64"><circle cx="32" cy="24" r="12"/><path d="M10 60c2-14 11-21 22-21s20 7 22 21z"/></svg></div>
          <strong>Participant</strong><small>Login ID</small><code>GV27 · ****</code>
          <div className="row"><i className="chip"/><i className="bar"/></div><div className="foot">9–10 January 2027 · IIT Bombay</div></div></div>
        <i className="frame"/><i className="beam"/></div>
      <p className="reg-id-status"><i/><span className="scan">Scanning your ID…</span><span className="ok">Access granted</span></p>
    </div>}
    <header className="topbar">
      <div className="brand">
        <a className="logo-secret-trigger" href={PUBLIC_SITE} aria-label="Genvision 2027 home">
          <img className="brand-logo" src="https://res.cloudinary.com/nlzahcrj/image/upload/w_320/v1796513057/genvision2027/hpmilqzmw0ipouybpvds.png" alt="Genvision logo" />
        </a>
        <span>Genvision 2027</span>
      </div>
      <a className="top-label" href={`${MAIN_SITE}/participant`} onClick={toDashboard}>Participant dashboard</a>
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
