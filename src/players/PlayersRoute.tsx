"use client";

import { useEffect, useState } from "react";
import type { PlayerSnapshot } from "../snapshots/build";

const LOW_SAMPLE_SETS = 10;
const dateFmt = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "medium" });

type State = { status: "loading" } | { status: "missing" } | { status: "ready"; data: PlayerSnapshot };

function usePlayer(id: number | null): State {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    if (id === null) return setState({ status: "missing" });
    let cancelled = false;
    setState({ status: "loading" });
    fetch(`/snapshots/players/${id}.json`)
      .then((res) => (res.ok ? (res.json() as Promise<PlayerSnapshot>) : null))
      .catch(() => null)
      .then((data) => !cancelled && setState(data ? { status: "ready", data } : { status: "missing" }));
    return () => {
      cancelled = true;
    };
  }, [id]);
  return state;
}

function NotFoundPlayer() {
  return (
    <>
      <h1>We couldn&apos;t find that player</h1>
      <p>The link may be wrong.</p>
      <a href="/tournaments">Back to tournaments</a>
    </>
  );
}

function PlayerPage({ id }: { id: number }) {
  const state = usePlayer(id);
  if (state.status === "loading") return <p>Loading player…</p>;
  if (state.status === "missing") return <NotFoundPlayer />;
  const p = state.data;
  const characters = [p.main && `Main: ${p.main}`, p.secondary && `Secondary: ${p.secondary}`].filter(Boolean).join(" · ");
  return (
    <>
      <h1>{p.gamerTag}</h1>
      <p>
        {p.region ? `Region: ${p.region}` : "No Region"}
        {characters ? ` · ${characters}` : ""}
      </p>
      <p>
        <a href={p.startggUrl}>View on StartGG</a>
      </p>
      <h2>Career stats</h2>
      <dl>
        <dt>Win Rate</dt>
        <dd>{p.winRate === null ? "—" : `${(p.winRate * 100).toFixed(1)}%`}</dd>
        <dt>Sets</dt>
        <dd>{p.setsWon}-{p.setsPlayed - p.setsWon} ({p.setsPlayed} played)</dd>
        <dt>Tournaments</dt>
        <dd>{p.tournaments}</dd>
        <dt>Best placement</dt>
        <dd>{p.bestPlacement}</dd>
        <dt>First year</dt>
        <dd>{p.firstYear}</dd>
      </dl>
      {p.setsPlayed < LOW_SAMPLE_SETS && <p>Low sample: fewer than {LOW_SAMPLE_SETS} sets played, so this record is not ranked.</p>}
      <h2>Tournament history</h2>
      <table>
        <thead>
          <tr><th>Date</th><th>Tournament</th><th>Placement</th><th>Seed</th></tr>
        </thead>
        <tbody>
          {p.history.map((h) => (
            <tr key={h.tournamentId}>
              <td>{dateFmt(h.startAt)}</td>
              <td><a href={`/tournaments/${h.tournamentId}/${h.tournamentSlug}`}>{h.tournamentName}</a></td>
              <td>{h.placement}</td>
              <td>{h.seed ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Routes /players/<startgg id>/<cosmetic slug>. Props mirror the URL. */
export function PlayersRoute({ pathname }: { pathname: string }) {
  const [, id] = /^\/players\/([^/]+)/.exec(pathname) ?? [];
  return <main>{id !== undefined && /^\d+$/.test(id) ? <PlayerPage id={Number(id)} /> : <NotFoundPlayer />}</main>;
}
