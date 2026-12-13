"use client";

import { useEffect, useState } from "react";
import { playerSlug, type TournamentSnapshot, type TournamentSummary } from "../snapshots/build";
import { MIN_DATE, selectTournaments } from "./list";
import { RegionsNav } from "../regions/RegionsRoute";
import { UpsetItem } from "../weekly/WeeklyRoute";

const SNAPSHOTS = "/snapshots/";

async function load<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(SNAPSHOTS + path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

type State<T> = { status: "loading" } | { status: "missing" } | { status: "ready"; data: T };

export function useSnapshot<T>(path: string | null): State<T> {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  useEffect(() => {
    if (path === null) return setState({ status: "missing" });
    let cancelled = false;
    setState({ status: "loading" });
    load<T>(path).then((data) => !cancelled && setState(data ? { status: "ready", data } : { status: "missing" }));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state;
}

export const tournamentHref = (t: { id: number; slug: string }) => `/tournaments/${t.id}/${t.slug}`;

function href(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `/tournaments?${s}` : "/tournaments";
}

function shiftWeek(weekStart: string, days: number): string {
  const d = new Date(weekStart + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const dateFmt = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "medium" });

function TournamentRow({ t }: { t: TournamentSummary }) {
  return (
    <li>
      <a href={tournamentHref(t)}>{t.name}</a> <span>{dateFmt(t.startAt)}</span>
      {t.city ? <span> · {t.city}</span> : null}
    </li>
  );
}

function TournamentsList({ search, now }: { search: string; now: number }) {
  const state = useSnapshot<{ tournaments: TournamentSummary[] }>("tournaments/index.json");
  const regions = useSnapshot<{ regions: { slug: string; name: string }[] }>("regions/index.json");
  if (state.status === "loading") return <p>Loading tournaments…</p>;
  if (state.status === "missing") return <p>Tournaments are unavailable right now.</p>;
  const params = new URLSearchParams(search);
  const view = selectTournaments(state.data.tournaments, params, now);
  const base = {
    q: view.q || undefined,
    region: view.region || undefined,
    from: view.from || undefined,
    to: view.to || undefined,
    week: view.weekStart && params.get("week") ? view.weekStart : undefined };
  const heading = view.weekStart ? `Week of ${view.weekStart}` : "Search results";
  return (
    <>
      <form method="get" action="/tournaments" role="search">
        <input type="search" name="q" defaultValue={view.q} aria-label="Search tournaments by name" placeholder="Search tournaments" />
        <label>
          Region{" "}
          <select key={regions.status} name="region" defaultValue={view.region}>
            <option value="">All regions</option>
            {regions.status === "ready" && regions.data.regions.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
          </select>
        </label>{" "}
        <label>
          From <input type="date" name="from" min={MIN_DATE} defaultValue={view.from} />
        </label>{" "}
        <label>
          To <input type="date" name="to" min={MIN_DATE} defaultValue={view.to} />
        </label>{" "}
        <button type="submit">Search</button>
      </form>
      {view.upcoming.length > 0 && (
        <section aria-labelledby="upcoming-h">
          <h2 id="upcoming-h">Upcoming</h2>
          <ul>{view.upcoming.map((t) => <TournamentRow key={t.id} t={t} />)}</ul>
        </section>
      )}
      <section aria-labelledby="list-h">
        <h2 id="list-h">{heading}</h2>
        {view.weekStart && (
          <nav aria-label="Week navigation">
            <a href={href({ week: shiftWeek(view.weekStart, -7) })}>Previous week</a>{" "}
            <a href={href({ week: shiftWeek(view.weekStart, 7) })}>Next week</a>
          </nav>
        )}
        {view.rows.length === 0 ? (
          <p>No tournaments found</p>
        ) : (
          <ul>{view.rows.map((t) => <TournamentRow key={t.id} t={t} />)}</ul>
        )}
        {view.totalPages > 1 && (
          <nav aria-label="Pagination">
            {view.page > 1 && (
              <a href={href({ ...base, page: view.page > 2 ? String(view.page - 1) : undefined })}>Previous page</a>
            )}{" "}
            <span>
              Page {view.page} of {view.totalPages}
            </span>{" "}
            {view.page < view.totalPages && <a href={href({ ...base, page: String(view.page + 1) })}>Next page</a>}
          </nav>
        )}
      </section>
    </>
  );
}

function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  return delta > 0 ? `+${delta}` : String(delta);
}

function NotFoundTournament() {
  return (
    <>
      <h1>We couldn&apos;t find that tournament</h1>
      <p>The link may be wrong.</p>
      <a href="/tournaments">Back to tournaments</a>
    </>
  );
}

function TournamentPage({ id }: { id: number }) {
  const state = useSnapshot<TournamentSnapshot>(`tournaments/${id}.json`);
  if (state.status === "loading") return <p>Loading tournament…</p>;
  if (state.status === "missing") return <NotFoundTournament />;
  const t = state.data;
  return (
    <>
      <h1>{t.name}</h1>
      <p>
        {dateFmt(t.startAt)}
        {t.venue ? ` · ${t.venue}` : ""}
        {t.city ? `, ${t.city}` : ""}
      </p>
      <p>
        <a href={t.startggUrl}>View on StartGG</a>
      </p>
      <table>
        <thead>
          <tr>
            <th>Place</th>
            <th>Player</th>
            <th>Seed</th>
            <th>Seed vs placement</th>
          </tr>
        </thead>
        <tbody>
          {t.standings.map((s) => (
            <tr key={`${s.placement}-${s.gamerTag}`}>
              <td>{s.placement}</td>
              <td>{s.iowaPlayer && s.playerId != null ? <a href={`/players/${s.playerId}/${playerSlug(s.gamerTag)}`}>{s.gamerTag}</a> : s.gamerTag}</td>
              <td>{s.seed ?? "—"}</td>
              <td>{formatDelta(s.delta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section aria-labelledby="t-upsets-h">
        <h2 id="t-upsets-h">Upsets</h2>
        {(t.upsets ?? []).length === 0 ? <p>No upsets</p> : <ol>{t.upsets.map((u) => <UpsetItem key={u.setId} u={u} showTournament={false} />)}</ol>}
      </section>
    </>
  );
}

/** Routes /tournaments (list) and /tournaments/<startgg id>/<cosmetic slug> (detail). Props mirror the URL. */
export function TournamentsRoute({ pathname, search, now }: { pathname: string; search: string; now: number }) {
  const [, id] = /^\/tournaments\/([^/]+)/.exec(pathname) ?? [];
  return <main><RegionsNav />{id === undefined ? <>
    <h1>Tournaments</h1>
    <TournamentsList search={search} now={now} />
  </> : /^\d+$/.test(id) ? <TournamentPage id={Number(id)} /> : <NotFoundTournament />}</main>;
}
