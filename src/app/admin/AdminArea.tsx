"use client";

import { useEffect, useState } from "react";
import { PlayersTab } from "./PlayersTab";
import { SyncNow } from "./SyncNow";
import { getSession, isAdmin, type Session } from "../../lib/auth";

const TABS = ["Players", "Needs a main", "Fantasy tournaments"] as const;

export function AdminArea() {
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Players");
  useEffect(() => setSession(getSession()), []);

  if (!isAdmin(session)) return <main>Admin only.</main>;

  return (
    <main>
      <h1>Admin</h1>
      <SyncNow token={session!.idToken} />
      <div role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <section role="tabpanel">
        <h2>{tab}</h2>
        {tab === "Players" ? <PlayersTab token={session!.idToken} /> : <p>Coming soon.</p>}
      </section>
    </main>
  );
}
