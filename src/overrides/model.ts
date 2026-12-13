/** Override domain model: the three overridable fields and the fixed character roster. */
export const FIELDS = ["main", "secondary", "region"] as const;
export type OverrideField = (typeof FIELDS)[number];

/** Overrides for one player; absent means "use StartGG's answer". */
export interface PlayerOverrides {
  main?: string;
  secondary?: string;
  /** Region slug from the Region config. */
  region?: string;
}
export type OverrideMap = Record<number, PlayerOverrides>;

export interface HistoryEntry {
  /** Unix milliseconds. */
  at: number;
  field: OverrideField;
  old: string | null;
  new: string | null;
}

/** Fixed Smash Ultimate roster (fighters pass included); the Admin picks from this list only. */
export const ROSTER: readonly string[] = [
  "Mario", "Donkey Kong", "Link", "Samus", "Dark Samus", "Yoshi", "Kirby", "Fox", "Pikachu", "Luigi", "Ness", "Captain Falcon",
  "Jigglypuff", "Peach", "Daisy", "Bowser", "Ice Climbers", "Sheik", "Zelda", "Dr. Mario", "Pichu", "Falco", "Marth", "Lucina",
  "Young Link", "Ganondorf", "Mewtwo", "Roy", "Chrom", "Mr. Game & Watch", "Meta Knight", "Pit", "Dark Pit", "Zero Suit Samus",
  "Wario", "Snake", "Ike", "Pokemon Trainer", "Diddy Kong", "Lucas", "Sonic", "King Dedede", "Olimar", "Lucario", "R.O.B.",
  "Toon Link", "Wolf", "Villager", "Mega Man", "Wii Fit Trainer", "Rosalina & Luma", "Little Mac", "Greninja", "Mii Brawler",
  "Mii Swordfighter", "Mii Gunner", "Palutena", "Pac-Man", "Robin", "Shulk", "Bowser Jr.", "Duck Hunt", "Ryu", "Ken", "Cloud",
  "Corrin", "Bayonetta", "Inkling", "Ridley", "Simon", "Richter", "King K. Rool", "Isabelle", "Incineroar", "Piranha Plant",
  "Joker", "Hero", "Banjo & Kazooie", "Terry", "Byleth", "Min Min", "Steve", "Sephiroth", "Pyra/Mythra", "Kazuya", "Sora",
];
