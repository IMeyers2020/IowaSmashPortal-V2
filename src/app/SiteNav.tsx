import { RegionsNav } from "../regions/RegionsRoute";

export const GAME_LINKS = [
  { href: "/daily/", label: "Daily Player Game" },
  { href: "/fantasy/", label: "Fantasy Bracket" },
] as const;

/** Top navigation shared by every page: Portal pages, the Regions list and both Games. */
export function SiteNav() {
  return (
    <nav aria-label="Main" className="site-nav">
      <a href="/" className="brand">Iowa Smash</a>
      <ul>
        <li><a href="/">Home</a></li>
        <li><a href="/tournaments">Tournaments</a></li>
        <li><a href="/rankings">Rankings</a></li>
        <li><a href="/weekly">Weekly Stats</a></li>
        <li><RegionsNav /></li>
        {GAME_LINKS.map((g) => (
          <li key={g.href} className="game-link"><a href={g.href}>{g.label}</a></li>
        ))}
      </ul>
    </nav>
  );
}
