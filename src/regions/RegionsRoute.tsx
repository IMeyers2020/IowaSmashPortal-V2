"use client";

import type { TournamentSummary } from "../snapshots/build";
import { RankingsTable } from "../rankings/RankingsRoute";
import { dateFmt, tournamentHref, useSnapshot } from "../tournaments/TournamentsRoute";

export const RECENT_COUNT = 10;
type RegionList = { regions: { slug: string; name: string }[] };

/** Nav entry listing every Region, linking to its page. */
export function RegionsNav() {
  const state = useSnapshot<RegionList>("regions/index.json");
  if (state.status !== "ready") return null;
  return (
    <nav aria-label="Regions">
      <details>
        <summary>Regions</summary>
        <ul>
          {state.data.regions.map((r) => (
            <li key={r.slug}>
              <a href={`/regions/${r.slug}`}>{r.name}</a>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}

function NotFoundRegion() {
  return (
    <>
      <h1>We couldn&apos;t find that Region</h1>
      <a href="/tournaments">Back to tournaments</a>
    </>
  );
}

function RegionPage({ slug }: { slug: string }) {
  const regions = useSnapshot<RegionList>("regions/index.json");
  const index = useSnapshot<{ tournaments: TournamentSummary[] }>("tournaments/index.json");
  if (regions.status === "loading" || index.status === "loading") return <p>Loading Region…</p>;
  const region = regions.status === "ready" ? regions.data.regions.find((r) => r.slug === slug) : undefined;
  if (!region) return <NotFoundRegion />;
  const recent =
    index.status === "ready"
      ? index.data.tournaments.filter((t) => t.region === slug).sort((a, b) => b.startAt - a.startAt).slice(0, RECENT_COUNT)
      : [];
  return (
    <>
      <h1>{region.name}</h1>
      <h2>Recent tournaments</h2>
      {recent.length === 0 ? (
        <p>No tournaments found</p>
      ) : (
        <ul>
          {recent.map((t) => (
            <li key={t.id}>
              <a href={tournamentHref(t)}>{t.name}</a> <span>{dateFmt(t.startAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <h2>Rankings, this year</h2>
      <RankingsTable path={`rankings/${slug}/this-year.json`} />
      <a href={`/rankings?scope=${encodeURIComponent(slug)}`}>Other periods</a>{" "}
      <a href={`/tournaments?region=${encodeURIComponent(slug)}`}>See all {region.name} tournaments</a>
    </>
  );
}

/** Routes /regions/<slug>. Props mirror the URL. */
export function RegionsRoute({ pathname }: { pathname: string }) {
  const [, slug] = /^\/regions\/([^/]+)/.exec(pathname) ?? [];
  return (
    <main>
      <RegionsNav />
      {slug ? <RegionPage slug={slug} /> : <NotFoundRegion />}
    </main>
  );
}
