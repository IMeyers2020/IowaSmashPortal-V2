import type { StartggClient } from "./client";
import type { RawEvent, RawSet, RawStanding, RawTournament } from "./raw";

export const ULTIMATE_VIDEOGAME_ID = 1386;
const TOURNAMENT_PER_PAGE = 50;
const STANDINGS_PER_PAGE = 100;
const SETS_PER_PAGE = 40;

const TOURNAMENTS_QUERY = `query IowaTournaments($page: Int!, $perPage: Int!, $state: String!, $videogameId: ID!, $afterDate: Timestamp!) {
  tournaments(query: { page: $page, perPage: $perPage, filter: { addrState: $state, videogameIds: [$videogameId], afterDate: $afterDate } }) {
    pageInfo { totalPages }
    nodes { id name slug startAt venueName venueAddress city addrState isOnline
      events(filter: { videogameId: [$videogameId] }) { id name numEntrants teamRosterSize { maxPlayers } } }
  }
}`;
const STANDINGS_QUERY = `query EventStandings($eventId: ID!, $page: Int!, $perPage: Int!) {
  event(id: $eventId) { standings(query: { page: $page, perPage: $perPage }) {
    pageInfo { totalPages }
    nodes { placement entrant { id name initialSeedNum participants { player { id gamerTag user { location { state city } } } } } } } }
}`;
const SETS_QUERY = `query EventSets($eventId: ID!, $page: Int!, $perPage: Int!) {
  event(id: $eventId) { sets(page: $page, perPage: $perPage, sortType: STANDARD) {
    pageInfo { totalPages }
    nodes { id round state displayScore winnerId games { id } slots { entrant { id initialSeedNum } } } } }
}`;

async function pages<N>(
  client: StartggClient,
  doc: string,
  vars: Record<string, unknown>,
  perPage: number,
  pick: (data: any) => { pageInfo: { totalPages: number }; nodes: N[] },
): Promise<N[]> {
  const all: N[] = [];
  for (let page = 1, total = 1; page <= total; page++) {
    const conn = pick(await client.query(doc, { ...vars, page, perPage }));
    total = conn.pageInfo.totalPages;
    all.push(...conn.nodes);
  }
  return all;
}

function toStanding(n: any): RawStanding {
  return {
    placement: n.placement,
    entrantId: n.entrant.id,
    playerId: n.entrant.participants?.[0]?.player?.id ?? null,
    gamerTag: n.entrant.participants?.[0]?.player?.gamerTag ?? n.entrant.name,
    seed: n.entrant.initialSeedNum ?? null,
    location: n.entrant.participants?.[0]?.player?.user?.location
      ? { state: n.entrant.participants[0].player.user.location.state ?? null, city: n.entrant.participants[0].player.user.location.city ?? null }
      : null,
  };
}

function toSet(n: any): RawSet {
  const slots = (n.slots ?? []).map((s: any) =>
    s.entrant ? { entrantId: s.entrant.id as number, seed: (s.entrant.initialSeedNum ?? null) as number | null } : null,
  );
  return {
    id: String(n.id),
    round: n.round,
    winnerEntrantId: n.winnerId ?? null,
    displayScore: n.displayScore ?? null,
    isDq: n.state === 3 && n.displayScore === "DQ" && n.games == null,
    isBye: slots.filter(Boolean).length < 2,
    slots,
  };
}

export interface TournamentPage {
  tournaments: RawTournament[];
  totalPages: number;
}

/** One page of Iowa tournaments, with standings and sets for events that have started. */
export async function fetchTournamentPage(
  client: StartggClient,
  opts: { afterDate: number; now: number; page: number; perPage?: number },
): Promise<TournamentPage> {
  const conn = (
    await client.query<any>(TOURNAMENTS_QUERY, {
      state: "IA",
      videogameId: ULTIMATE_VIDEOGAME_ID,
      afterDate: opts.afterDate,
      page: opts.page,
      perPage: opts.perPage ?? TOURNAMENT_PER_PAGE,
    })
  ).tournaments;
  const out: RawTournament[] = [];
  for (const n of conn.nodes as any[]) {
    const started = n.startAt <= opts.now;
    const events: RawEvent[] = [];
    for (const e of n.events ?? []) {
      if (e.teamRosterSize) continue; // singles only
      const vars = { eventId: e.id };
      const standings = started ? (await pages<any>(client, STANDINGS_QUERY, vars, STANDINGS_PER_PAGE, (d) => d.event.standings)).map(toStanding) : [];
      const sets = started ? (await pages<any>(client, SETS_QUERY, vars, SETS_PER_PAGE, (d) => d.event.sets)).map(toSet) : [];
      events.push({ id: e.id, name: e.name, numEntrants: e.numEntrants ?? 0, standings, sets });
    }
    out.push({
      id: n.id,
      name: n.name,
      slug: n.slug,
      startAt: n.startAt,
      venueName: n.venueName ?? null,
      venueAddress: n.venueAddress ?? null,
      city: n.city ?? null,
      addrState: n.addrState ?? null,
      isOnline: !!n.isOnline,
      events,
    });
  }
  return { tournaments: out, totalPages: conn.pageInfo.totalPages };
}

export async function fetchIowaTournaments(
  client: StartggClient,
  opts: { afterDate: number; now: number },
): Promise<RawTournament[]> {
  const all: RawTournament[] = [];
  for (let page = 1, total = 1; page <= total; page++) {
    const res = await fetchTournamentPage(client, { ...opts, page });
    total = res.totalPages;
    all.push(...res.tournaments);
  }
  return all;
}
