"use client";

import type { RankingsSnapshot } from "../snapshots/build";
import { RegionsNav } from "../regions/RegionsRoute";
import { useSnapshot } from "../tournaments/TournamentsRoute";

const PERIOD_LABELS = { "this-year": "This year", "last-year": "Last year", "all-time": "All-time" } as const;
type Period = keyof typeof PERIOD_LABELS;
const asOfFmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "medium" });

/** Ranked table with its 'as of' and 'Iowa events only' labels. */
export function RankingsTable({ path }: { path: string }) {
  const state = useSnapshot<RankingsSnapshot>(path);
  if (state.status === "loading") return <p>Loading rankings…</p>;
  if (state.status === "missing") return <p>Rankings are unavailable right now.</p>;
  const { entries, asOf } = state.data;
  return (
    <>
      <p>
        Rankings as of {asOfFmt(asOf)} · Iowa events only · players need 10+ sets
      </p>
      {entries.length === 0 ? (
        <p>No ranked players yet</p>
      ) : (
        <table>
          <thead>
            <tr><th>Rank</th><th>Player</th><th>Win Rate</th><th>Sets</th></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{e.rank}</td>
                <td><a href={`/players/${e.id}/${e.slug}`}>{e.gamerTag}</a></td>
                <td>{(e.winRate * 100).toFixed(1)}%</td>
                <td>{e.setsWon}-{e.setsPlayed - e.setsWon} ({e.setsPlayed})</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** Routes /rankings. `search` mirrors the URL query (scope, period) so views are shareable. */
export function RankingsRoute({ search }: { search: string }) {
  const regions = useSnapshot<{ regions: { slug: string; name: string }[] }>("regions/index.json");
  const params = new URLSearchParams(search);
  const list = regions.status === "ready" ? regions.data.regions : [];
  const wantedScope = params.get("scope") ?? "statewide";
  const scope = wantedScope === "statewide" || list.some((r) => r.slug === wantedScope) ? wantedScope : "statewide";
  const wantedPeriod = params.get("period") ?? "this-year";
  const period: Period = wantedPeriod in PERIOD_LABELS ? (wantedPeriod as Period) : "this-year";
  // Wait for the Region list before choosing a scope, so a Region link is not briefly replaced by statewide.
  const ready = regions.status !== "loading";
  return (
    <main>
      <RegionsNav />
      <h1>Rankings</h1>
      <form method="get" action="/rankings">
        <label>
          Scope{" "}
          <select key={`${regions.status}-${scope}`} name="scope" defaultValue={scope}>
            <option value="statewide">Statewide</option>
            {list.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
          </select>
        </label>{" "}
        <label>
          Period{" "}
          <select name="period" defaultValue={period}>
            {Object.entries(PERIOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>{" "}
        <button type="submit">Show</button>
      </form>
      {ready ? <RankingsTable path={`rankings/${scope}/${period}.json`} /> : <p>Loading rankings…</p>}
    </main>
  );
}
