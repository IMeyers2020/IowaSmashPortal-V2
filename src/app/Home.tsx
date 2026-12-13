"use client";

import { useEffect, useState } from "react";
import { AuthNav } from "./AuthNav";
import { GAME_LINKS } from "./SiteNav";
import type { RankingsSnapshot, TournamentSummary, WeekSnapshot } from "../snapshots/build";
import { isUpcoming } from "../lib/week";
import { dateFmt, tournamentHref, useSnapshot } from "../lib/snapshots";
import { UpsetItem } from "../weekly/WeeklyRoute";

export const MANIFEST_URL = "/snapshots/manifest.json";
export const UPCOMING_COUNT = 5;
export const TOP_PLAYERS_COUNT = 10;

type Manifest = { schemaVersion: number; dataUpdatedAt: string };
type WeekIndex = { latestCompleted: string };

function formatUpdated(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function LastWeek() {
  const index = useSnapshot<WeekIndex>("weeks/index.json");
  const target = index.status === "ready" ? index.data.latestCompleted : null;
  const week = useSnapshot<WeekSnapshot>(target ? `weeks/${target}.json` : null);
  const loading = index.status === "loading" || (target !== null && week.status === "loading");
  const upset = week.status === "ready" ? week.data.upsets[0] : undefined;
  return (
    <section aria-labelledby="home-week-h" className="card wide">
      <h2 id="home-week-h">Last week{week.status === "ready" ? `: ${week.data.weekStart}` : ""}</h2>
      {loading ? (
        <p>Loading…</p>
      ) : week.status !== "ready" ? (
        <p>No weekly results yet</p>
      ) : (
        <>
          <h3>Winners</h3>
          {week.data.winners.length === 0 ? (
            <p>No winners last week</p>
          ) : (
            <ul>
              {week.data.winners.map((w) => (
                <li key={`${w.tournamentId}-${w.eventName}`}>
                  {w.playerId != null ? <a href={`/players/${w.playerId}`}>{w.gamerTag}</a> : w.gamerTag} won{" "}
                  <a href={`/tournaments/${w.tournamentId}/${w.tournamentSlug}`}>{w.tournamentName}</a>
                </li>
              ))}
            </ul>
          )}
          <h3>Biggest Upset</h3>
          {upset ? <ul><UpsetItem u={upset} /></ul> : <p>No upsets last week</p>}
        </>
      )}
      <a href="/weekly">All Weekly Stats</a>
    </section>
  );
}

function Upcoming({ now }: { now: number }) {
  const state = useSnapshot<{ tournaments: TournamentSummary[] }>("tournaments/index.json");
  const next = state.status === "ready"
    ? state.data.tournaments.filter((t) => isUpcoming(t.startAt, now)).sort((a, b) => a.startAt - b.startAt).slice(0, UPCOMING_COUNT)
    : [];
  return (
    <section aria-label="Upcoming tournaments" className="card">
      <h2>Upcoming tournaments</h2>
      {state.status === "loading" ? (
        <p>Loading…</p>
      ) : next.length === 0 ? (
        <p>No upcoming tournaments</p>
      ) : (
        <ul>
          {next.map((t) => (
            <li key={t.id}>
              <a href={tournamentHref(t)}>{t.name}</a> <span>{dateFmt(t.startAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <a href="/tournaments">All tournaments</a>
    </section>
  );
}

function TopPlayers() {
  const state = useSnapshot<RankingsSnapshot>("rankings/statewide/this-year.json");
  const entries = state.status === "ready" ? state.data.entries.slice(0, TOP_PLAYERS_COUNT) : [];
  return (
    <section aria-label="Top players" className="card">
      <h2>Top players</h2>
      {state.status === "loading" ? (
        <p>Loading…</p>
      ) : entries.length === 0 ? (
        <p>No ranked players yet</p>
      ) : (
        <ol>
          {entries.map((e) => (
            <li key={e.id}>
              <a href={`/players/${e.id}/${e.slug}`}>{e.gamerTag}</a> <span>{(e.winRate * 100).toFixed(1)}%</span>
            </li>
          ))}
        </ol>
      )}
      <a href="/rankings">Full rankings</a>
    </section>
  );
}

const GAME_BLURBS: Record<string, string> = {
  "/daily/": "Guess the Iowa player from clues, once a day.",
  "/fantasy/": "Pick your bracket and test your read on the scene.",
};

function Games() {
  return (
    <section aria-label="Games" className="games wide">
      {GAME_LINKS.map((g) => (
        <a key={g.href} href={g.href} className="game-card">
          <strong>{g.label}</strong>
          <span>{GAME_BLURBS[g.href]}</span>
        </a>
      ))}
    </section>
  );
}

export function Home({ now = Math.floor(Date.now() / 1000) }: { now?: number }) {
  const [updated, setUpdated] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    fetch(MANIFEST_URL)
      .then((res) => (res.ok ? (res.json() as Promise<Manifest>) : Promise.reject(res.status)))
      .then((m) => !cancelled && setUpdated(m.dataUpdatedAt))
      .catch(() => !cancelled && setUpdated(null));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <header>
        <AuthNav />
      </header>
      <main>
        <h1>Iowa Smash Portal</h1>
        <p className="lede">Tournaments, regions, rankings and weekly stats for Iowa Smash Ultimate.</p>
        <div className="dashboard">
          <LastWeek />
          <Upcoming now={now} />
          <TopPlayers />
          <Games />
        </div>
      </main>
      <footer>
        {updated === undefined
          ? "Loading data time…"
          : updated === null
            ? "Data update time unavailable"
            : `Data updated ${formatUpdated(updated)}`}
      </footer>
    </>
  );
}
