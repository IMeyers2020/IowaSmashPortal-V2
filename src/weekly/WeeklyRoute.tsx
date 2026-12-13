"use client";

import { useState } from "react";
import type { WeekSnapshot, WeekUpset } from "../snapshots/build";
import { TOP_UPSETS } from "../snapshots/build";
import { useSnapshot } from "../tournaments/TournamentsRoute";
import { RegionsNav } from "../regions/RegionsRoute";

type WeekIndex = { weeks: string[]; currentWeek: string; latestCompleted: string };

export function UpsetItem({ u, showTournament = true }: { u: Pick<WeekUpset, "gap" | "winner" | "loser" | "eventName"> & Partial<WeekUpset>; showTournament?: boolean }) {
  return (
    <li>
      +{u.gap}: {u.winner.gamerTag} (seed {u.winner.seed}) beat {u.loser.gamerTag} (seed {u.loser.seed})
      {showTournament && u.tournamentName ? <> at <a href={`/tournaments/${u.tournamentId}/${u.tournamentSlug}`}>{u.tournamentName}</a></> : null}
    </li>
  );
}

function WeekView({ week, index }: { week: WeekSnapshot; index: WeekIndex }) {
  const [region, setRegion] = useState("");
  const regions = useSnapshot<{ regions: { slug: string; name: string }[] }>("regions/index.json");
  const pos = index.weeks.indexOf(week.weekStart);
  const prev = pos > 0 ? index.weeks[pos - 1] : null;
  const next = pos >= 0 && pos < index.weeks.length - 1 ? index.weeks[pos + 1] : null;
  const match = <T extends { region: string | null }>(x: T) => !region || x.region === region;
  const winners = week.winners.filter(match);
  const upsets = week.upsets.filter(match).slice(0, TOP_UPSETS);
  const tournaments = week.tournaments.filter(match);
  return (
    <>
      <h1>Weekly Stats</h1>
      <h2>Week of {week.weekStart}{week.inProgress ? <> <em>(in progress)</em></> : null}</h2>
      <nav aria-label="Week navigation">
        {prev && <a href={`/weekly?week=${prev}`}>Previous week</a>}{" "}
        {next && <a href={`/weekly?week=${next}`}>Next week</a>}
      </nav>
      <label>
        Region{" "}
        <select value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="">All regions</option>
          {regions.status === "ready" && regions.data.regions.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
        </select>
      </label>
      {tournaments.length === 0 ? (
        <p>No qualifying tournaments this week</p>
      ) : (
        <>
          <section aria-labelledby="winners-h">
            <h3 id="winners-h">Winners</h3>
            {week.inProgress ? (
              <p>Winners will appear once the Week is final.</p>
            ) : winners.length === 0 ? (
              <p>No winners this week</p>
            ) : (
              <ul>
                {winners.map((w) => (
                  <li key={`${w.tournamentId}-${w.eventName}`}>
                    {w.playerId != null ? <a href={`/players/${w.playerId}`}>{w.gamerTag}</a> : w.gamerTag} won{" "}
                    <a href={`/tournaments/${w.tournamentId}/${w.tournamentSlug}`}>{w.tournamentName}</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <section aria-labelledby="upsets-h">
        <h3 id="upsets-h">Upsets</h3>
        {upsets.length === 0 ? <p>No upsets this week</p> : <ol>{upsets.map((u) => <UpsetItem key={`${u.tournamentId}-${u.setId}`} u={u} />)}</ol>}
      </section>
    </>
  );
}

function WeeklyPage({ requested }: { requested: string | null }) {
  const index = useSnapshot<WeekIndex>("weeks/index.json");
  const target = index.status === "ready" ? (requested && index.data.weeks.includes(requested) ? requested : index.data.latestCompleted) : null;
  const week = useSnapshot<WeekSnapshot>(target ? `weeks/${target}.json` : null);
  if (index.status === "loading" || (target && week.status === "loading")) return <p>Loading weekly stats…</p>;
  if (index.status === "missing" || week.status !== "ready") return <p>Weekly stats are unavailable right now.</p>;
  return <WeekView week={week.data} index={index.data} />;
}

/** /weekly?week=YYYY-MM-DD (a Monday); defaults to the latest completed Week. */
export function WeeklyRoute({ search }: { search: string }) {
  return <main><RegionsNav /><WeeklyPage requested={new URLSearchParams(search).get("week")} /></main>;
}
