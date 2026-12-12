# StartGG API facts for Iowa player and tournament data

Research for issue #2. Only primary sources are used. Facts are either **Documented** (stated by a source) or marked **Inference** (derived by us, to be verified against live data). The old SmashUltimateWorlde repo was not used.

## Sources

| Tag | Source |
|---|---|
| [Intro] | https://developer.start.gg/docs/intro |
| [Auth] | https://developer.start.gg/docs/authentication (source: [authentication.md](https://github.com/smashgg/developer-portal/blob/master/docs/authentication.md)) |
| [Limits] | https://developer.start.gg/docs/rate-limits (source: [rate-limits.md](https://github.com/smashgg/developer-portal/blob/master/docs/rate-limits.md)) |
| [Send] | https://developer.start.gg/docs/sending-requests ([source](https://github.com/smashgg/developer-portal/blob/master/docs/sending-requests.md)) |
| [Gloss] | https://developer.start.gg/docs/glossary ([source](https://github.com/smashgg/developer-portal/blob/master/docs/glossary.md)) |
| [Ex/name] | Official example queries: https://github.com/smashgg/developer-portal/tree/master/docs/examples/queries |
| [Schema/Type] | `https://smashgg-schema.netlify.app/reference/<type>.doc.html`; root: https://smashgg-schema.netlify.app/reference/query.doc.html |
| [Projects] | https://developer.start.gg/projects#statistics (data file: [projects.js](https://github.com/smashgg/developer-portal/blob/master/website/data/projects.js); the page renders the list client-side) |

The schema reference leaves most fields undescribed, so what a field means in practice must be confirmed with live queries.

## 1. Auth, endpoint, limits

- Single GraphQL endpoint `https://api.start.gg/gql/alpha`. POST with JSON body `{query, operationName?, variables?}` is "highly recommended"; GET also works. [Send]
- Every request needs `Authorization: Bearer <token>`. Tokens are created in Developer Settings, are shown once, and **expire after 1 year**. [Auth]
- OAuth exists (https://developer.start.gg/docs/oauth/oauth-overview). The docs' read examples only need a token (Inference: OAuth is not needed for public reads).
- Rate limit: "You may not average more than **80 requests per 60 seconds**." Error: `Rate limit exceeded - api-token`. [Limits]
- Object limit: "maximum of **1000 objects per request** (this includes nested objects)." Error: `Query complexity too high...`. [Limits]
- Page size: `perPage` on `TournamentQuery` and `StandingPaginationQuery` has "Maximum value of 512" [Schema/TournamentQuery, Schema/StandingPaginationQuery]. Because the 1000-object cap counts nested objects, nested queries need much smaller pages (Inference). `Player.recentStandings` limit defaults to 3, max 20. [Schema/Player]
- Consequence: ingestion must be a throttled, paginated, resumable job (about 1.3 requests/sec average). The token is a secret and must never be committed.

## 2. Finding Iowa tournaments

`Query.tournaments(query: TournamentQuery!)` returns a `TournamentConnection`. [Schema/Query]

- `TournamentQuery`: `page`, `perPage` (max 512), `sortBy` (String; example `"startAt asc"` in [Ex/tournaments-by-videogame]), `filter: TournamentPageFilter`, `sort`. [Schema/TournamentQuery]
- `TournamentPageFilter` has 26 fields, including `addrState`, `countryCode`, `venueName`, `location {distanceFrom, distance}`, `afterDate`, `beforeDate`, `videogameIds`, `past`, `upcoming`, `published`, `publiclySearchable`, `hasOnlineEvents`, `isFeatured`, `ownerId`, `name`, `ids`. Only `ownerId` and `isCurrentUserAdmin` have descriptions. [Schema/TournamentPageFilter]
- **State filter**: the official example filters with `addrState: "CT"` (two-letter abbreviation), so Iowa is presumably `"IA"` (Inference). [Ex/tournaments-by-location]
- **Radius filter**: `location: {distanceFrom: "lat,lng", distance: "50mi"}`. Useful for border-region events (Omaha, Quad Cities) that `addrState` would misclassify. [Ex/tournaments-by-location, Schema/TournamentLocationFilter]
- **Venue**: `venueName` is a filter; `venueAddress` is a returned field. [Schema/TournamentPageFilter, Schema/Tournament]
- Game filter: `videogameIds: [1386]` is Super Smash Bros. Ultimate (listed in [Ex/videogame-id-by-name]). Melee is 1.
- Date window: `afterDate` / `beforeDate` (Timestamp). Units are not stated on the filter; other Timestamp fields are described as "unix timestamp" (e.g. `Event.createdAt`). [Schema/Event]
- Useful returned fields: `addrState`, `city`, `countryCode`, `venueName`, `venueAddress`, `lat`, `lng`, `postalCode`, `timezone`, `isOnline`, `hasOfflineEvents`, `numAttendees`, `startAt`, `endAt`, `slug`, `state` (CREATED/ACTIVE/COMPLETED). [Schema/Tournament]
- Online tournaments: how `addrState` is set for them is not documented. Use `hasOnlineEvents`/`isOnline` and `Event.isOnline` to flag or exclude them (Inference).
- Open question: `addrState` is a plain `String` with no documented constraints; confirm the actual spellings for Iowa with a live query.

Suggested query shape (following the official example pattern):

```graphql
query IowaTournaments($page: Int!, $perPage: Int!, $gameId: ID!) {
  tournaments(query: {
    page: $page, perPage: $perPage, sortBy: "startAt asc",
    filter: { addrState: "IA", videogameIds: [$gameId], past: true }
  }) { pageInfo { total totalPages } nodes { id name slug addrState city venueName startAt } }
}
```

## 3. Structure: tournament, event, phase, phase group, set, game

Glossary: a Tournament is a page of one or more Events; an Event has one or more Phases; a Phase has Phase Groups (pools); a Phase Group has Sets; a Set has Games. [Gloss]

- `Tournament.events(limit, filter)` returns `[Event]`. `Event` has `videogame`, `type` (one vs multiple participants per entrant), `numEntrants`, `isOnline`, `state`, `startAt`. [Schema/Tournament, Schema/Event]
- `Event.phases(state, phaseId)`, `Event.phaseGroups`, `Event.sets(page, perPage, sortType, filters)`, `Event.standings(query)`, `Event.entrants(query)`. [Schema/Event]
- `Phase`: `bracketType`, `groupCount`, `numSeeds`, `phaseOrder`, `phaseGroups(query)`, `seeds(query)`, `sets(...)`. [Schema/Phase]
- `PhaseGroup`: `bracketType`, `displayIdentifier`, `numRounds`, `seeds`, `sets`, `standings`, `rounds`. [Schema/PhaseGroup]
- `Set`: `id`, `winnerId`, `slots` (`[SetSlot]`), `games`, `round` (negative values are losers bracket), `fullRoundText`, `identifier`, `state` (Int), `completedAt`, `startedAt`, `bestOf`, `displayScore`, `wPlacement`, `lPlacement`, `vodUrl`, `phaseGroup`, `event`. [Schema/Set]
- `SetSlot`: `entrant`, `seed`, `standing` (standing within this set), `slotIndex`, `prereqType`, `prereqId`, `prereqPlacement`. [Schema/SetSlot]
- `Game`: `selections` (`[[GameSelection]]`), `stage`, `winnerId` (`[Int]`). [Schema/Game] The official example also queries `orderNum`, `entrant1Score`, `entrant2Score`; for Smash, score is stocks remaining. [Ex/set-game-data]
- `SetFilters` (18 fields) can filter by `eventIds`, `phaseIds`, `phaseGroupIds`, `tournamentIds`, `playerIds`, `entrantIds`, `state`, `roundNumber`, `entrantSize` (use `[1]` for 1v1), `isEventOnline`, `hideEmpty`, `showByes`, `updatedAfter`, `hasVod`. [Schema/SetFilters]
- `Set.winnerId` is typed `Int` while ids elsewhere are `ID`. [Schema/Set]
- `Set.state` is an `Int`; the schema does not define its values. The example response for a finished set shows `state: 3` [Ex/set-game-data]. Verify before filtering on it.
- Identity chain: Set, SetSlot.entrant, Entrant.participants, Participant.player or Participant.user, User.player. Definitions: User is an account; Player is "not necessarily linked to a User"; Participant is a person's representation in a Tournament (competitors and spectators); Entrant is the representation in an Event. [Gloss]
- Efficient per-event ingestion: page `Event.sets` with a small `perPage` (to stay under 1000 nested objects), selecting `winnerId`, `slots{entrant{id participants{player{id gamerTag}}} seed{seedNum}}`, `completedAt`, `round`. [Ex/sets-in-event]

## 4. Seeding and final placement

- Initial seed: `Entrant.initialSeedNum` is "Entrant's seed number in the first phase of the event." [Schema/Entrant]
- Phase-level seeds: `Phase.seeds` and `PhaseGroup.seeds` return `Seed` with `seedNum`, `placement`, `entrant`, `players`, `groupSeedNum`. The example pages seeds with `pageInfo { total totalPages }`. [Schema/Seed, Ex/phase-seeds]
- Final placement: `Event.standings(query:{page, perPage})` returns `Standing.placement` (plus `isFinal`, `entrant`, `player`, `stats`, `setRecordWithoutByes`). [Schema/Standing, Ex/event-standings]
- `Entrant.standing` gives one entrant's placement, but "All entrants queried must be in the same event (for now)." [Schema/Entrant]
- `Standing.standing` is deprecated in favour of `placement`. [Schema/Standing]
- `Standing.container` says which entity the standing belongs to: event standings show overall placement, set standings show placement within one set. [Schema/Standing]
- Phases carry their own seeds, so "seed" for upset analysis should be `initialSeedNum` (first phase) or an explicitly chosen phase seed (Inference).

## 5. What each stat needs

| Stat | Fields required | Notes |
|---|---|---|
| Set win rate | For each completed 1v1 set: `winnerId`, `slots[].entrant.id`, entrant to player id. Filter `entrantSize:[1]`, exclude byes. | Compare `winnerId` with each slot's `entrant.id` (Inference). DQ handling is not documented; check `displayScore` and game counts on real DQs. |
| Game win rate | `Set.games[].winnerId`, `selections` | Game data is reporter-optional (section 6). |
| Upsets | `Entrant.initialSeedNum` (or `Seed.seedNum`) vs `Standing.placement`; or per set, winner seed vs loser seed from `slots[].seed.seedNum` | "Upset" has no API definition; the formula is our decision. Community trackers exist (section 8). |
| Top 8 | `Standing.placement <= 8` per event (singles, Ultimate, offline, Iowa) | Placements are shared in elimination brackets (for example several players at 5th or 7th), so verify how ties appear before counting top 8 by rows (Inference). |
| Event filtering | `Event.videogame.id`, `Event.type`, `Event.isOnline`, `Event.numEntrants` | Needed to exclude doubles, side events and other games. |

## 6. Player location and character data, and sparsity

**Location**
- `User.location: Address` is described as "Public location info for this user". `Address` has `city`, `state`, `stateId`, `country`, `countryId`, `id`. [Schema/User, Schema/Address]
- `Player` has no location field. Its fields are `id`, `gamerTag`, `prefix`, `user`, `rankings`, `sets`, `recentStandings`. [Schema/Player] The path is Player, `user`, `location`, and `Player.user` can be absent because a Player is "not necessarily linked to a User". [Gloss]
- `User.name` and `User.birthday` are described as respecting "user publishing settings", so public values depend on user privacy. `User.email`, `Participant.email` and `Participant.contactInfo` are admin-only (null for non-admins). [Schema/User, Schema/Participant] Do not rely on or store these.
- **Sparsity**: the primary sources give no coverage figures for location. Because it is optional and privacy-controlled, expect many missing or free-form values (Inference). Measure the null rate for entrants at Iowa events before defining "Iowa player" as `User.location.state`. A proxy that needs no profile data is "played at an Iowa tournament".

**Characters**
- Characters are exposed only per game: `Game.selections[][]` gives `GameSelection.character { id name }`, plus `entrant`, `participant`, `orderNum`, `selectionType`, `selectionValue`. [Schema/Game, Schema/GameSelection, Ex/set-game-data]
- There is no "main character" field on Player, User or Participant. [Schema/Player, Schema/User, Schema/Participant] A player's characters must be derived from reported games.
- `Videogame.characters` lists all characters (`Character`: `id`, `name`, `images`). [Schema/Videogame, Schema/Character]
- **Sparsity**: game-level data exists only where the result reporter entered it. The official example shows a game with `stage: null` [Ex/set-game-data]. No coverage rates are published, so assume character data is incomplete, especially at local events (Inference). Measure coverage on a sample of Iowa sets.
- Request `GameSelection.entrant` explicitly to map each selection to its entrant; the official example response omits it. [Ex/set-game-data, Schema/GameSelection]

## 7. Other useful pieces

- `Player.rankings(limit, videogameId)`: "Published rankings from the last 3 years, at most one per ranking series." `Player.sets(page, perPage, opponentId, filters)` gives set history and head-to-head. `Player.recentStandings(videogameId, limit, startAt, endAt, excludeOnlineEvents, onlySinglesEvents, excludeOfflineEvents)` is capped at 20. [Schema/Player] Good for spot checks; bulk ingestion should go through events.
- Root `Query` fields: `tournament(s)`, `event`, `phase`, `phaseGroup`, `set`, `seed`, `entrant`, `player`, `user`, `participant`, `videogame(s)`, `league(s)`, `team`, `shop`, `stream`, `streamQueue`, `currentUser`. [Schema/Query]
- There is no root field to search players by name or location (no `players`). [Schema/Query] Player discovery therefore goes through tournaments, events and entrants.
- `Tournament.participants(query)` includes spectators; use `Event.entrants` or `Event.standings` for competitors. [Schema/Tournament, Gloss]

## 8. What community projects already solve

Source: the official Community Projects list, Statistics category (40 entries). [Projects] They are listed by start.gg, but their quality is not reviewed here; they are leads, not authority.

- **Upsets**: Start.gg Upset Tracker (https://github.com/Fulkssie/start.gg-Upset-Tracker); Upsets.gg (http://upsets.gg/); Startgg Seed Finder (https://github.com/jpfiorilla/startgg-seedfinder).
- **Regional stats and dashboards**: Local Meta, "aggregates Smash Ultimate data by region into a dashboard including player stats, events, and matchup analysis" (https://local-meta.vercel.app/); ohiofgc.com, regional site using the API for Elo rankings and stats (https://ohiofgc.com/); Smash Ultimate Tournament Dashboard (https://ssbu-series-dashboard.vercel.app/).
- **Rankings, Elo, PR tooling**: UltRank (https://github.com/kenniky/ultrank-scoring); UOElo (https://github.com/syn7hgg/uoelo); PR Bot (https://github.com/jaygard0706/prBot); Start.gg CLI, H2H records and tournament data for PR panels (https://github.com/erik-larson01/startgg_tracker); Lucky Stats, Melee (https://luckystats.gg/).
- **Player stats, top 8, results**: Start.gg Player Stats (https://github.com/hannahherbig/starting); Stats from Start.gg API (https://github.com/Erak0s/Stats-from-start.gg-API); Start.gg Convert Top 8 To Liquipedia (https://github.com/SamuelioX/StartGG-Convert-Top8-To-Liquipedia); SmashRecap, year in review for SSBU players (https://recap.pns.gg/); setsonstream.tv, sets sortable by character, player, tournament (https://setsonstream.tv/).

Implication: win rate, upsets and top 8 are all computable from the API and have community precedent. None of the listed entries is described as Iowa-specific. We did not review their code.

## 9. Open questions that need live queries (requires a token)

1. Exact `addrState` values for Iowa tournaments ("IA" vs "Iowa"), and radius search vs state filter coverage.
2. Null rate of `User.location` for entrants at Iowa events.
3. Coverage of `Game.selections` characters for Iowa Ultimate sets.
4. Meaning of `Set.state` values, how DQs appear, and how tied placements appear in `Standing.placement`.
5. Timestamp units for `afterDate` and `beforeDate`.
6. A practical `perPage` for set and standing queries that stays under 1000 objects with the identity chain selected.
