import { render, screen, within } from "@testing-library/react";
import { DataUpdated } from "../src/app/DataUpdated";
import { Home } from "../src/app/Home";
import { SiteNav } from "../src/app/SiteNav";

function stub(files: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const key = url.replace("/snapshots/", "");
      return key in files ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404 };
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

const NOW = 1_800_000_000;
const DAY = 86400;
const manifest = { schemaVersion: 1, dataUpdatedAt: "2026-03-14T18:30:00Z" };
const weekIndex = { schemaVersion: 1, weeks: ["2026-03-02"], currentWeek: "2026-03-09", latestCompleted: "2026-03-02" };
const upset = (gap: number, winner: string) => ({
  setId: winner, gap, round: 1, eventName: "Singles", tournamentId: 1, tournamentSlug: "t1", tournamentName: "Ames Weekly", region: "ames",
  winner: { playerId: 1, gamerTag: winner, seed: 10 }, loser: { playerId: 2, gamerTag: "Loser", seed: 1 },
});
const week = {
  schemaVersion: 1, weekStart: "2026-03-02", inProgress: false,
  tournaments: [{ id: 1, slug: "t1", name: "Ames Weekly", region: "ames", startAt: 0 }],
  winners: [{ tournamentId: 1, tournamentSlug: "t1", tournamentName: "Ames Weekly", region: "ames", eventName: "Singles", entrants: 12, playerId: 5, gamerTag: "Champ" }],
  upsets: [upset(9, "Alpha"), upset(8, "Beta")],
};
const summary = (id: number, startAt: number) => ({ id, slug: `t${id}`, name: `Event ${id}`, startAt, weekStart: "2026-03-02", city: "Ames", region: "ames", entrants: 20 });
const tournaments = { schemaVersion: 1, tournaments: [summary(1, NOW - DAY), ...[7, 6, 5, 4, 3, 2].map((d) => summary(100 + d, NOW + d * DAY))] };
const entries = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, id: i + 1, slug: `p${i + 1}`, gamerTag: `Player${i + 1}`, region: null, winRate: 0.9 - i / 100, setsWon: 20, setsPlayed: 25 }));
const rankings = { schemaVersion: 1, scope: "statewide", period: "this-year", year: 2026, asOf: "2026-03-10T00:00:00Z", entries };
const full = { "manifest.json": manifest, "weeks/index.json": weekIndex, "weeks/2026-03-02.json": week, "tournaments/index.json": tournaments, "rankings/statewide/this-year.json": rankings };

describe("Home page", () => {
  it("shows the latest Week's winners and biggest Upset", async () => {
    stub(full);
    render(<Home now={NOW} />);
    const sec = await screen.findByRole("region", { name: /Last week/ });
    expect(await within(sec).findByText("Champ")).toBeInTheDocument();
    expect(within(sec).getByText(/Alpha/)).toBeInTheDocument();
    expect(within(sec).queryByText(/Beta/)).toBeNull();
    expect(within(sec).getByRole("link", { name: /Weekly Stats/ })).toHaveAttribute("href", "/weekly");
  });

  it("lists the next 5 upcoming tournaments soonest first, excluding past ones", async () => {
    stub(full);
    render(<Home now={NOW} />);
    const sec = await screen.findByRole("region", { name: "Upcoming tournaments" });
    const items = await within(sec).findAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent("Event 102");
    expect(items[4]).toHaveTextContent("Event 106");
    expect(within(sec).queryByText("Event 1")).toBeNull();
    expect(within(sec).getByRole("link", { name: "Event 102" })).toHaveAttribute("href", "/tournaments/102/t102");
  });

  it("keeps a tournament that started earlier today (Central) in Upcoming", async () => {
    stub({ ...full, "tournaments/index.json": { schemaVersion: 1, tournaments: [summary(7, NOW - 3600), summary(8, NOW - 2 * DAY)] } });
    render(<Home now={NOW} />);
    const sec = await screen.findByRole("region", { name: "Upcoming tournaments" });
    expect(await within(sec).findByRole("link", { name: "Event 7" })).toBeInTheDocument();
    expect(within(sec).queryByText("Event 8")).toBeNull();
  });

  it("shows the top 10 statewide players", async () => {
    stub(full);
    render(<Home now={NOW} />);
    const sec = await screen.findByRole("region", { name: "Top players" });
    const items = await within(sec).findAllByRole("listitem");
    expect(items).toHaveLength(10);
    expect(within(sec).getByRole("link", { name: "Player1" })).toHaveAttribute("href", "/players/1/p1");
    expect(within(sec).queryByText("Player11")).toBeNull();
  });

  it("has a call-to-action card for each Game", async () => {
    stub({});
    render(<Home now={NOW} />);
    const sec = screen.getByRole("region", { name: "Games" });
    expect(within(sec).getByRole("link", { name: /Daily Player Game/ })).toHaveAttribute("href", "/daily/");
    expect(within(sec).getByRole("link", { name: /Fantasy Bracket/ })).toHaveAttribute("href", "/fantasy/");
  });

  it("shows empty states when snapshots are missing", async () => {
    stub({});
    render(<Home now={NOW} />);
    expect(await screen.findByText("No weekly results yet")).toBeInTheDocument();
    expect(await screen.findByText("No upcoming tournaments")).toBeInTheDocument();
    expect(await screen.findByText("No ranked players yet")).toBeInTheDocument();
  });
});

describe("Site footer", () => {
  it("shows the manifest's data-updated time in the footer", async () => {
    stub(full);
    render(<DataUpdated />);
    const footer = await screen.findByRole("contentinfo");
    expect(await within(footer).findByText(/Mar 14, 2026/)).toBeInTheDocument();
    expect(footer).toHaveTextContent("Data updated");
  });

  it("says the data time is unavailable when the manifest cannot be loaded", async () => {
    stub({});
    render(<DataUpdated />);
    expect(await screen.findByRole("contentinfo")).toHaveTextContent("Data update time unavailable");
  });

});

describe("Site navigation", () => {
  it("reaches every Portal page and both Games", () => {
    stub({});
    render(<SiteNav />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const hrefs = Object.fromEntries(within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]));
    expect(hrefs).toMatchObject({
      Home: "/",
      Tournaments: "/tournaments",
      Rankings: "/rankings",
      "Weekly Stats": "/weekly",
      "Daily Player Game": "/daily/",
      "Fantasy Bracket": "/fantasy/",
    });
  });

  it("lists Regions in the nav", async () => {
    stub({ "regions/index.json": { regions: [{ slug: "ames", name: "Ames" }] } });
    render(<SiteNav />);
    expect(await screen.findByRole("link", { name: "Ames" })).toHaveAttribute("href", "/regions/ames");
  });
});
