"use client";
import { useState } from "react";

type Participant = { fullName:string; email:string; mobile:string; whatsapp:string; gender:string; college:string; degree:string; otherDegree:string; branch:string };
const blank = (): Participant => ({ fullName:"", email:"", mobile:"", whatsapp:"", gender:"", college:"", degree:"", otherDegree:"", branch:"" });
const degrees = ["B.Sc.","B.Tech","M.Sc","M.Tech","PhD","Post Doc","Class 11","Class 12","Other"];

export default function RegistrationForm() {
  const [participationType,setParticipationType]=useState<"individual"|"group">("individual");
  const [teamName,setTeamName]=useState("");
  const [person,setPerson]=useState<Participant>(blank());
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [success,setSuccess]=useState(false);
  const update=(k:keyof Participant,v:string)=>setPerson(old=>({...old,[k]:v}));
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setMessage("");
    try {
      const res=await fetch("/api/registrations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({participationType,teamName:participationType==="group"?teamName:"",...person,consent})});
      const data=await res.json();
      if(!res.ok) throw new Error(data.diagnostic ? `${data.error} (${data.diagnostic})` : (data.error||"That didn't go through. Please try again."));
      setSuccess(true);
    } catch(err:any){setMessage(err instanceof TypeError ? "We couldn't reach the server. Please check your internet connection and try again." : (err.message||"Something went wrong on our end. Please try again in a moment."));} finally{setBusy(false);}
  };
  if(success) return <section className="success-panel"><div className="success-icon">✓</div><div className="eyebrow">All done</div><h2>You're <em>in!</em></h2><p>Thanks for registering, {person.fullName.trim().split(" ")[0]}. We've got your details. {participationType==="group"&&teamName.trim()?`Your spot is saved under "${teamName.trim()}". Once your teammates register with the same team name, we'll group you all together.`:"You're registered as an individual participant."} Keep an eye on your inbox and WhatsApp for updates from the team.</p><button className="primary-btn" onClick={()=>{setTeamName("");setPerson(blank());setConsent(false);setParticipationType("individual");setSuccess(false);}}>Register someone else <span>↗</span></button></section>;
  return <form className="registration-form" onSubmit={submit}>
    <section className="form-section participation-section">
      <div className="section-head"><div><span className="step">Step 1</span><h2>First, how are you joining us?</h2><p>Going solo or with a team? Either works. Just pick what fits.</p></div><span className="required-note">Everything is required unless it says optional</span></div>
      <div className="participation-options">
        <button type="button" className={`participation-option ${participationType==="individual"?"active":""}`} onClick={()=>{setParticipationType("individual");setTeamName("");}}>
          <span className="option-icon">01</span><span className="option-copy"><strong>Just me</strong><small>I'm taking part on my own.</small></span><span className="option-radio">{participationType==="individual"?"✓":""}</span>
        </button>
        <button type="button" className={`participation-option ${participationType==="group"?"active":""}`} onClick={()=>setParticipationType("group")}>
          <span className="option-icon">02</span><span className="option-copy"><strong>With a team</strong><small>Each of us signs up separately, under one shared team name.</small></span><span className="option-radio">{participationType==="group"?"✓":""}</span>
        </button>
      </div>
    </section>
    <section className="form-section">
      <div className="section-head"><div><span className="step">Step 2</span><h2>Tell us a bit about you</h2><p>We'll use these details to get in touch about the event. Teammates each fill in their own form.</p></div></div>
      <div className="form-grid">
        <label>Your full name<input required autoComplete="name" value={person.fullName} onChange={e=>update("fullName",e.target.value)} placeholder="Same as per student ID"/></label>
        <label>Email address<input required type="email" autoComplete="email" value={person.email} onChange={e=>update("email",e.target.value)} placeholder="name@example.com"/></label>
        <label>Mobile number<input required type="tel" autoComplete="tel" value={person.mobile} onChange={e=>update("mobile",e.target.value)} placeholder="Mobile number"/></label>
        <label>WhatsApp number<input required type="tel" value={person.whatsapp} onChange={e=>update("whatsapp",e.target.value)} placeholder="WhatsApp number"/></label>
        <label>Gender<select required value={person.gender} onChange={e=>update("gender",e.target.value)}><option value="">Choose one</option>{["Male","Female","Other","Prefer not to say"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="wide">Your college or school<input required value={person.college} onChange={e=>update("college",e.target.value)} placeholder="Full name, as printed on your student ID"/></label>
        <label>What are you studying?<select required value={person.degree} onChange={e=>update("degree",e.target.value)}><option value="">Choose your degree or class</option>{degrees.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Branch or specialization<input required value={person.branch} onChange={e=>update("branch",e.target.value)} placeholder="e.g. Computer Science, Biomedical, Commerce"/></label>
        {person.degree==="Other" && <label className="wide">Which degree or class is that?<input required value={person.otherDegree} onChange={e=>update("otherDegree",e.target.value)} placeholder="Tell us in your own words"/></label>}
      </div>
    </section>
    {participationType==="group"&&<section className="form-section team-section">
      <div className="section-head"><div><span className="step">Step 3</span><h2>What's your team called? <span className="optional-tag">Optional</span></h2><p>Agree on one name with your teammates and use it on everyone's form. We'll match them up for you. Capital letters and extra spaces don't matter. Haven't picked a name yet? Just leave it blank.</p></div></div>
      <label className="team-label">Team name<input maxLength={100} value={teamName} onChange={e=>setTeamName(e.target.value)} placeholder="e.g. The Innovators"/><small>No pressure. You can skip this for now.</small></label>
    </section>}
    <div className="form-end">
      <label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>I confirm that these details are correct, and I'm happy for Genvision to use them to manage my registration and run the event.</span></label>
      {message && <div className="error-message">{message}</div>}
      <button className="primary-btn submit-btn" disabled={busy||!consent}>{busy?"Sending…":"Register me"} <span>↗</span></button>
      <p className="privacy-note">Your details are stored safely, and only the Genvision organizing team can see them.</p>
    </div>
  </form>;
}
