"use client";
import { useEffect, useState } from "react";
import { MAIN_SITE, MAIN_PORTAL_API } from "@/lib/site";
import PaymentStep, { type Account, isSchoolStudent, schoolAccommodationMessage } from "./PaymentStep";

type Participant = { aadhaarLast4:string; fullName:string; email:string; mobile:string; whatsapp:string; gender:string; college:string; degree:string; otherDegree:string; branch:string };
const blank = (): Participant => ({ aadhaarLast4:"", fullName:"", email:"", mobile:"", whatsapp:"", gender:"", college:"", degree:"", otherDegree:"", branch:"" });
const degrees = ["B.Sc.","B.Tech","M.Sc","M.Tech","Class 11","Class 12","Other"];

export default function RegistrationForm() {
  const [person,setPerson]=useState<Participant>(blank());
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  // Students see their details once more before registering (browsers often auto-fill the wrong values).
  const [reviewing,setReviewing]=useState(false);
  const [message,setMessage]=useState("");
  const [account,setAccount]=useState<Account|null>(null);
  // Registered: the form is stamped and pulled off the clipboard, then the payment slip slides in
  const [stamped,setStamped]=useState(false);
  // Admins can pause new registrations; the form is replaced by their note while paused.
  const [closedNote,setClosedNote]=useState<string|null>(null);
  useEffect(()=>{fetch(`${MAIN_PORTAL_API}/config`).then(r=>r.json()).then(c=>setClosedNote(c?.registrationsPaused ? (c.registrationsPausedMessage||"Registrations are closed right now. Please check back later.") : null)).catch(()=>{});},[]);
  const update=(k:keyof Participant,v:string)=>{setReviewing(false);setPerson(old=>({...old,[k]:v}));};
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!reviewing){setReviewing(true);setMessage("");setTimeout(()=>document.getElementById("review-details")?.scrollIntoView({behavior:"smooth",block:"center"}),50);return;}
    setBusy(true);setMessage("");
    try {
      const res=await fetch("/api/registrations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({participationType:"individual",teamName:"",...person,consent})});
      const data=await res.json();
      if(!res.ok) throw new Error(data.diagnostic ? `${data.error} (${data.diagnostic})` : (data.error||"That didn't go through. Please try again."));
      const acc={loginId:data.loginId,temporaryPassword:data.temporaryPassword,fee:data.fee,paymentToken:data.paymentToken};
      const showSlip=()=>{setAccount(acc);setTimeout(()=>document.querySelector(".clipboard")?.scrollIntoView({behavior:"smooth",block:"start"}),60);};
      if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){showSlip();return;}
      document.querySelector(".registration-form .form-letterhead")?.scrollIntoView({behavior:"smooth",block:"start"});
      setStamped(true);setTimeout(showSlip,1500);
    } catch(err:any){setMessage(err instanceof TypeError ? "We couldn't reach the server. Please check your internet connection and try again." : (err.message||"Something went wrong on our end. Please try again in a moment."));} finally{setBusy(false);}
  };
  if(account) return <PaymentStep account={account} name={person.fullName} email={person.email} mobile={person.mobile} gender={person.gender} degree={person.degree==="Other" ? person.otherDegree : person.degree}/>;
  if(closedNote) return <section className="form-section">
    <div className="paused-note" role="status"><strong>Registrations are paused.</strong> {closedNote}</div>
    <p>Already registered? <a href={`${MAIN_SITE}/participant`}>Open your participant dashboard</a> to log in, pay and sign up for events.</p>
  </section>;
  return <form className={`registration-form${stamped?" is-stamped":""}`} onSubmit={submit} autoComplete="on">
    {stamped && <div className="rubber-stamp slam" aria-hidden="true">Registered<small>Genvision 2027</small></div>}
    <header className="form-letterhead">
      <img src="https://res.cloudinary.com/nlzahcrj/image/upload/w_160/v1796513057/genvision2027/hpmilqzmw0ipouybpvds.png" alt="" />
      <div className="lh-text"><small>Indian Institute of Technology Bombay · Department of Biosciences and Bioengineering</small><strong>Genvision 2027 · Participant admission form</strong><span>9–10 January 2027 · IIT Bombay, Powai</span></div>
      <dl className="office-box" aria-hidden="true"><dt>Form no.</dt><dd>GV27 / REG</dd><dt>For office use</dt><dd className="blank"> </dd></dl>
    </header>
    <section className="form-section">
      <div className="section-head"><div><h2>Tell us a bit about you</h2><p>We'll use these details to get in touch about the event. Everyone signs up individually; you can join events as a team later from your dashboard.</p></div><span className="required-note">All fields shown are required</span></div>
      <div className="form-grid">
        <label>Your full name<input required name="name" autoComplete="name" value={person.fullName} onChange={e=>update("fullName",e.target.value)} placeholder="Same as per student ID"/></label>
        <label>Email address<input required type="email" name="email" autoComplete="email" value={person.email} onChange={e=>update("email",e.target.value)} placeholder="you@example.com"/></label>
        <label>Mobile number<input required type="tel" name="mobile" autoComplete="tel-national" inputMode="numeric" value={person.mobile} onChange={e=>update("mobile",e.target.value)} placeholder="Mobile number"/></label>
        <label>WhatsApp number<input required type="tel" name="gv-whatsapp" autoComplete="off" inputMode="numeric" value={person.whatsapp} onChange={e=>update("whatsapp",e.target.value)} placeholder="WhatsApp number"/></label>
        <label>Gender<select required name="gv-gender" autoComplete="off" value={person.gender} onChange={e=>update("gender",e.target.value)}><option value="">Choose one</option>{["Male","Female","Other","Prefer not to say"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="wide">Your college or school<input required name="gv-college" autoComplete="off" value={person.college} onChange={e=>update("college",e.target.value)} placeholder="As printed on your student ID"/></label>
        <label>What are you studying?<select required name="gv-degree" autoComplete="off" value={person.degree} onChange={e=>update("degree",e.target.value)}><option value="">Choose your degree or class</option>{degrees.map(x=><option key={x}>{x}</option>)}</select>{isSchoolStudent(person.degree==="Other" ? person.otherDegree : person.degree) && <small className="field-hint">{schoolAccommodationMessage}</small>}</label>
        <label>Branch or specialization<input required name="gv-branch" autoComplete="off" value={person.branch} onChange={e=>update("branch",e.target.value)} placeholder="e.g. Computer Science, Biomedical, Commerce"/></label>
        <label>Last 4 digits of Aadhaar card<input required name="gv-aadhaar-last4" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} value={person.aadhaarLast4} onChange={e=>update("aadhaarLast4",e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="e.g. 0123"/><small className="field-hint">Used to create your login ID.</small></label>
        {person.degree==="Other" && <label className="wide">Which degree or class is that?<input required name="gv-other-degree" autoComplete="off" value={person.otherDegree} onChange={e=>update("otherDegree",e.target.value)} placeholder="Tell us in your own words"/></label>}
      </div>
    </section>
    <div className="form-end">
      <label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>I confirm that these details are correct, and I'm happy for Genvision to use them to manage my registration and run the event.</span></label>
      {reviewing && <div className="review-box" id="review-details" role="status">
        <strong>Please check your details before registering</strong>
        <p>Your browser may have filled some boxes automatically. Make sure everything below is yours and correct.</p>
        <dl>{([["Name",person.fullName],["Email",person.email],["Mobile",person.mobile],["WhatsApp",person.whatsapp],["Gender",person.gender],["College / school",person.college],["Studying",person.degree==="Other" ? person.otherDegree : person.degree],["Branch",person.branch],["Aadhaar (last 4)",person.aadhaarLast4]] as [string,string][]).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <button type="button" className="secondary-btn" onClick={()=>{setReviewing(false);document.querySelector<HTMLInputElement>(".registration-form input")?.focus();}}>Edit details</button>
      </div>}
      {message && <div className="error-message">{message}</div>}
      <button className="primary-btn submit-btn" disabled={busy||!consent}>{busy?"Registering…":reviewing?"Yes, these are correct — register me":"Check my details"} <span>↗</span></button>
      <p className="privacy-note">Your details are stored safely, and only the Genvision organizing team can see them.</p>
    </div>
  </form>;
}
