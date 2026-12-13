/** Raw StartGG data as stored (immutable). Normalised only enough to flag DQs and byes. */
export interface RawStanding {
  placement: number;
  entrantId: number;
  playerId: number | null;
  gamerTag: string;
  seed: number | null;
  /** The player's StartGG profile location (privacy-dependent, often missing). */
  location?: { state: string | null; city: string | null } | null;
}
export interface RawSet {
  id: string;
  round: number;
  winnerEntrantId: number | null;
  displayScore: string | null;
  isDq: boolean;
  isBye: boolean;
  /** Entrants in the set's slots; null where a slot is empty (a bye). */
  slots: Array<{ entrantId: number; seed: number | null } | null>;
}
export interface RawEvent {
  id: number;
  name: string;
  numEntrants: number;
  standings: RawStanding[];
  sets: RawSet[];
}
export interface RawTournament {
  id: number;
  name: string;
  slug: string;
  startAt: number;
  venueName: string | null;
  venueAddress: string | null;
  city: string | null;
  addrState: string | null;
  isOnline: boolean;
  events: RawEvent[];
}
