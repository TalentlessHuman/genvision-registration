"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Participant } from "@/lib/bridge";
import { MAIN_SITE } from "@/lib/site";

type Group = {
  _id: string;
  teamName: string;
  teamNameKey?: string;
  participationType: string;
  createdAt: string;
  members: Participant[];
};

type Analytics = {
  gender: { name: string; value: number }[];
  degree: { name: string; value: number }[];
  branches: { name: string; value: number }[];
  registrationsByDay: { date: string; value: number }[];
};

function Breakdown({ title, rows }: { title: string; rows: { name: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return <section className="registration-admin-entry">
    <h3>{title}</h3>
    {!rows.length && <p>No registrations yet.</p>}
    {rows.map(row => <div className="registration-admin-college" key={row.name}>
      <span>{row.name}</span><strong>{row.value}</strong>
      <meter aria-label={row.name} min={0} max={max} value={row.value} />
    </div>)}
  </section>;
}

export default function AdminDashboard() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [events, setEvents] = useState<Record<string, string>>({});
  const [section, setSection] = useState<"participants" | "events" | "overview" | "analytics">("overview");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [analyticsMessage, setAnalyticsMessage] = useState("");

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

  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const response = await fetch("/api/registrations");
      if (response.status === 401) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);
      if (!response.ok) throw new Error("Could not load registrations.");
      const result = await response.json();
      setGroups(result.registrations);
      setEvents(result.events);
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
      setGroups([]);
      setEvents({});
      setAnalytics(null);
      setMessage("");
    } catch {
      setMessage("Could not sign out. Try again.");
    }
  }

  async function remove(target: { participantId?: string; teamNameKey?: string }, label: string) {
    if (!window.confirm(`Delete ${label} from both sites?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/registrations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target)
      });
      if (!response.ok) {
        const result = await response.json();
        setMessage(result.error || "Could not delete registration.");
      } else {
        setMessage("Registration deleted.");
      }
      await load();
    } catch {
      setMessage("Could not verify deletion. Refresh the participant list before retrying.");
    } finally {
      setBusy(false);
    }
  }

  const members = groups.flatMap(group => group.members);
  const teams = groups.filter(group => group.teamNameKey);
  const colleges = new Map<string, { name: string; count: number }>();
  for (const member of members) {
    const name = member.college?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const college = colleges.get(key);
    if (college) college.count += 1;
    else colleges.set(key, { name, count: 1 });
  }
  const topColleges = Array.from(colleges.values()).sort((a, b) => b.count - a.count).slice(0, 8);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleGroups = groups.filter(group => group.teamName.toLowerCase().includes(normalizedQuery)
    || group.members.some(member => [member.fullName, member.email, member.college].some(
      value => value?.toLowerCase().includes(normalizedQuery)
    )));

  async function exportRows() {
    const XLSX = await import("xlsx");
    const rows = visibleGroups.flatMap(group => group.members.map(member => ({
      Name: member.fullName, Email: member.email, Phone: member.mobile, WhatsApp: member.whatsapp,
      College: member.college, Degree: member.degree, Branch: member.branch, Gender: member.gender,
      Team: member.teamName || "", Registered: member.createdAt
    })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Participants");
    XLSX.writeFile(book, "genvision-registrations.xlsx");
  }

  return (
    <main className="registration-admin">
      <header className="registration-admin-header">
        <h1>Registration admin</h1>
        <div>
          <a href="/">Registration form</a>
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
            <button type="button" aria-pressed={section === "overview"} onClick={() => setSection("overview")}>Overview</button>
            <button type="button" aria-pressed={section === "analytics"} onClick={() => { setSection("analytics"); void loadAnalytics(); }}>Analytics</button>
            <button type="button" aria-pressed={section === "participants"} onClick={() => setSection("participants")}>Participants &amp; teams</button>
            <button type="button" aria-pressed={section === "events"} onClick={() => setSection("events")}>Event registrations</button>
          </nav>
          <button type="button" onClick={() => { setMessage(""); void load(); if (section === "analytics") void loadAnalytics(); }} disabled={busy}>{busy ? "Loading…" : "Refresh"}</button>
          </div>
          <section aria-busy={busy}>
            {section === "overview" ? (
              <>
                <h2>Registration overview</h2>
                <dl className="registration-admin-stats">
                  <div><dt>Participants</dt><dd>{members.length}</dd></div>
                  <div><dt>Teams</dt><dd>{teams.length}</dd></div>
                  <div><dt>Colleges</dt><dd>{colleges.size}</dd></div>
                  <div><dt>Events</dt><dd>{Object.keys(events).length}</dd></div>
                </dl>
                <div className="registration-admin-overview">
                  <section className="registration-admin-entry">
                    <h3>Top colleges by registrations</h3>
                    {!topColleges.length && <p>No college registrations yet.</p>}
                    {topColleges.map(college => (
                      <div className="registration-admin-college" key={college.name}>
                        <span>{college.name}</span><strong>{college.count}</strong>
                        <meter aria-label={college.name} min={0} max={topColleges[0].count} value={college.count} />
                      </div>
                    ))}
                  </section>
                  <section className="registration-admin-entry">
                    <h3>Team capacity</h3>
                    {!teams.length && <p>No teams registered yet.</p>}
                    <ul className="registration-admin-team-list">
                      {teams.map(team => <li key={team._id}>{team.teamName} <strong>{team.members.length}/4</strong></li>)}
                    </ul>
                  </section>
                </div>
              </>
            ) : section === "analytics" ? (
              <>
                <h2>Registration analytics</h2>
                {analyticsMessage && <p role="alert">{analyticsMessage}</p>}
                {!analytics && !analyticsMessage && <p>Loading analytics…</p>}
                {analytics && <div className="registration-admin-overview">
                  <Breakdown title="Registrations by day" rows={analytics.registrationsByDay.map(day => ({ name: day.date, value: day.value }))} />
                  <Breakdown title="Degree programmes" rows={analytics.degree} />
                  <Breakdown title="Gender breakdown" rows={analytics.gender} />
                  <Breakdown title="Top branches" rows={analytics.branches} />
                </div>}
              </>
            ) : section === "participants" ? (
              <>
                <div className="registration-admin-controls">
                  <div>
                    <h2>Participants ({members.length})</h2>
                    <p>{teams.length} registered teams</p>
                  </div>
                  <button type="button" onClick={() => void exportRows().catch(() => setMessage("Could not export registrations."))}
                    disabled={busy || !visibleGroups.length}>Export Excel</button>
                </div>
                <label className="registration-admin-search">Find a participant or team
                  <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, team, email or college" />
                </label>
                {!visibleGroups.length && !busy && <p>No registrations found.</p>}
                {visibleGroups.map(group => (
                  <details className="registration-admin-entry" key={group._id}>
                    <summary>{group.teamNameKey ? `${group.teamName} (${group.members.length} members)` : group.members[0]?.fullName}</summary>
                    {group.members.map(member => (
                      <article className="registration-admin-member" key={member._id}>
                        <div>
                          <strong>{member.fullName}</strong>
                          <dl className="registration-admin-member-fields">
                            {[
                              ["Email", member.email], ["Phone", member.mobile], ["WhatsApp", member.whatsapp],
                              ["College", member.college], ["Degree", member.degree], ["Branch", member.branch],
                              ["Gender", member.gender], ["Registered", new Date(member.createdAt).toLocaleDateString()]
                            ].filter(([, value]) => value).map(([label, value]) => (
                              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                            ))}
                          </dl>
                        </div>
                        <button type="button" className="admin-danger" disabled={busy}
                          onClick={() => remove({ participantId: member._id }, member.fullName)}>Delete participant</button>
                      </article>
                    ))}
                    {group.teamNameKey && <button type="button" className="admin-danger" disabled={busy}
                      onClick={() => remove({ teamNameKey: group.teamNameKey }, `team ${group.teamName}`)}>Delete team</button>}
                  </details>
                ))}
              </>
            ) : (
              <>
                <h2>Event registrations</h2>
                <p><a href={`${MAIN_SITE}/admin`}>Manage events on the main site</a></p>
                {!Object.keys(events).length && !busy && <p>No events found.</p>}
                {Object.entries(events).map(([id, name]) => {
                  const registered = members.filter(member => member.events.includes(id));
                  return (
                    <details className="registration-admin-entry" key={id}>
                      <summary>{name} ({registered.length})</summary>
                      {registered.map(member => (
                        <p key={member._id}><strong>{member.fullName}</strong> · {member.email} · {member.mobile} · {member.college}</p>
                      ))}
                    </details>
                  );
                })}
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}
