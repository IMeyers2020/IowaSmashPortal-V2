# Daily Player Game pool size (issue #16)

Measured 2026-12-13 against the live StartGG GraphQL API (`https://api.start.gg/gql/alpha`). Rules under test come from #12; query and coverage facts from #11.

## Answer

**The 50-player minimum is reachable today with no Overrides, by a wide margin.** Using StartGG location = Iowa as the Region proxy, **138 Iowa Players** qualify (3+ Iowa Tournaments in the trailing 12 months, Iowa location, derived main at 10+ games with selections and 50%+ share). **0 Overrides are needed to reach 50.** Even at 4+ tournaments the pool is 127.

Caveats that matter more than the headline: the real Region list is not defined yet (the Iowa proxy is not a Region), and 33 otherwise-qualifying players are blocked only by an undetermined main.

## Method

- Window: tournaments with `startAt` from 2025-12-13 to 2026-12-13 (Central), `addrState:"IA"`, `videogameIds:[1386]` -> **293 tournaments**, 411 Ultimate events.
- Events counted: `type == 1` (singles; `teamRosterSize` null) and `state == COMPLETED` -> **310 events**. (`type 5`/teams are doubles. One in-progress `ACTIVE` event was skipped.)
- Attendance: a player counts once per tournament they entered in any counted singles event. Players keyed by `participants[0].player.id`.
- Location: `participants[].user.location.state` (`IA` or `Iowa`, case-insensitive, counts as Iowa; a player with any Iowa value is Iowa). 
- Main: for every game in every set of those events, count the player's `selections` where `selectionType == CHARACTER`. Determined = 10+ such games and top character is 50%+ of them. Games counted over the same 12-month window and Iowa singles events only. (#12 does not state the window for the derivation; this is the narrowest reasonable choice, so main counts are, if anything, conservative.)
- Total ~870 requests, paced ~0.9s/request, sets perPage 30, entrants perPage 50. The script lived only in the session scratchpad; token never logged.

## Population

| Group | Players |
|---|---|
| Distinct players in the 310 events | 782 |
| StartGG location Iowa | 371 |
| Location another state | 177 |
| No usable state (`user` null or `location.state` null) | 234 (of which 58 have no `user`) |

## Pool size by minimum Iowa Tournaments

"Pool" = Iowa location + determined main. "Blocked" = Iowa location + tournaments threshold met, but no determined main. "No location" is reported separately because the fallback chain in #7 (most-attended) could place some of them in a Region.

| Min tournaments | Attended | Iowa location | **Pool (with main)** | Blocked only by undetermined main | No location | No location with determined main | Other state |
|---|---|---|---|---|---|---|---|
| 1 | 782 | 371 | 185 | 186 | 234 | 56 | 177 |
| 2 | 352 | 218 | 158 | 60 | 59 | 34 | 75 |
| **3 (rule)** | 253 | 171 | **138** | **33** | 37 | 25 | 45 |
| 4 | 220 | 154 | 127 | 27 | 29 | 22 | 37 |
| 5 | 199 | 139 | 117 | 22 | 25 | 18 | 35 |

At the 3+ rule: if no-location players with a determined main (25) were all placed in a Region by the fallback, the pool would be about 163. Treat that as an upper bound; the real Region list will also drop Iowa-located players whose city is in no Region (not measurable yet).

## Main-derivation breakdown (3+ tournaments, Iowa location, 171 players)

| Bucket | Players |
|---|---|
| Determined main (10+ games, 50%+ share) | 138 |
| 10+ games but top share under 50% (split mains) | 18 |
| 1-9 games with selections | 7 |
| 0 games with selections | 8 |

Sensitivities on the derivation rule at 3+ / Iowa: 5+ games and 50% share -> 143; 10+ games and 40% share -> 149. The rule is not very sensitive; split-main players are the main source of blocked players.

## Overrides needed

- To reach the 50-player minimum: **0**.
- To admit every otherwise-qualifying Iowa-located player (3+ tournaments): 33 Overrides.
- Players with no location also need a Region Override (or the fallback) before they can enter: 37 at 3+, of whom 12 also lack a determined main.

## Implications

- Ship the pool gate at 50 as specified; it would open immediately, with ~2.7x headroom at 3+ and ~2.5x at 4+. Raising the tournament minimum to 4 or 5 is still safe if a tighter pool is wanted.
- The admin "Needs a main" queue at launch is about 33 players (more if no-location players are placed by fallback), a reasonable manual workload.
- Headroom shrinks if the Region list leaves cities unassigned; re-measure once Regions are coded.

## Limitations

- Region proxy is StartGG location only; the Override > location > most-attended chain from #7 is not applied.
- A player's Iowa/other classification takes any Iowa value across their records; mixed-state records are rare and not separately counted.
- Out-of-state entrants who live elsewhere were excluded from the pool by location; 45 such players attended 3+ times.
- Players whose `participants[0].player` is null would be dropped; not observed to be significant.
- Counts are a point-in-time snapshot and will move as events complete.
