// Hand-trimmed to the shape of real StartGG GraphQL responses (api.start.gg/gql/alpha).
export const tournamentsPage1 = {
  tournaments: {
    pageInfo: { totalPages: 2 },
    nodes: [
      {
        id: 100,
        name: "Ames Weekly 12",
        slug: "tournament/ames-weekly-12",
        startAt: 1_767_222_000, // 2025-12-31 (Wed) 23:40 UTC... Dec 31 17:40 Central
        venueName: "Memorial Union",
        venueAddress: "2229 Lincoln Way, Ames, IA 50011, USA",
        city: "Ames",
        addrState: "IA",
        isOnline: false,
        events: [
          { id: 1001, name: "Ultimate Singles", numEntrants: 4, teamRosterSize: null },
          { id: 1002, name: "Ultimate Doubles", numEntrants: 4, teamRosterSize: { maxPlayers: 2 } },
        ],
      },
    ],
  },
};
export const tournamentsPage2 = {
  tournaments: {
    pageInfo: { totalPages: 2 },
    nodes: [
      {
        id: 200,
        name: "Des Moines Monthly",
        slug: "tournament/des-moines-monthly",
        startAt: 1_900_000_000,
        venueName: "Venue",
        venueAddress: "1 Main St, Des Moines, IA",
        city: "Des Moines",
        addrState: "IA",
        isOnline: false,
        events: [{ id: 2001, name: "Ultimate Singles", numEntrants: 0, teamRosterSize: null }],
      },
    ],
  },
};

export const standings1001 = {
  event: {
    standings: {
      pageInfo: { totalPages: 1 },
      nodes: [
        { placement: 1, entrant: { id: 11, name: "Sponsor | Alice", initialSeedNum: 2, participants: [{ player: { id: 501, gamerTag: "Alice", user: { location: { state: "IA", city: "Ames" } } } }] } },
        { placement: 2, entrant: { id: 12, name: "Bob", initialSeedNum: 1, participants: [{ player: { id: 502, gamerTag: "Bob" } }] } },
        { placement: 3, entrant: { id: 13, name: "Cy", initialSeedNum: 4, participants: [{ player: { id: 503, gamerTag: "Cy" } }] } },
        { placement: 4, entrant: { id: 14, name: "Di", initialSeedNum: 3, participants: [{ player: { id: 504, gamerTag: "Di" } }] } },
      ],
    },
  },
};

export const sets1001 = {
  event: {
    sets: {
      pageInfo: { totalPages: 1 },
      nodes: [
        { id: "s1", round: 1, state: 3, displayScore: "Alice 3 - Di 1", winnerId: 11, games: [{ id: 1 }, { id: 2 }], slots: [{ entrant: { id: 11, initialSeedNum: 2 } }, { entrant: { id: 14, initialSeedNum: 3 } }] },
        { id: "s2", round: 1, state: 3, displayScore: "DQ", winnerId: 12, games: null, slots: [{ entrant: { id: 12, initialSeedNum: 1 } }, { entrant: { id: 13, initialSeedNum: 4 } }] },
        { id: "s3", round: 2, state: 3, displayScore: "Alice 3 - Bob 2", winnerId: 11, games: [{ id: 3 }], slots: [{ entrant: { id: 11, initialSeedNum: 2 } }, { entrant: { id: 12, initialSeedNum: 1 } }] },
        { id: "s4", round: 1, state: 3, displayScore: null, winnerId: 14, games: null, slots: [{ entrant: { id: 14, initialSeedNum: 3 } }, { entrant: null }] },
      ],
    },
  },
};
