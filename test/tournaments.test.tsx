import { render, screen, within } from "@testing-library/react";
import { TournamentsRoute } from "../src/tournaments/TournamentsRoute";

// "Now" is Wed 2026-03-11 12:00 Central. Latest completed Week = Mon 2026-03-02.
const NOW = Math.floor(new Date("2026-03-11T12:00:00-05:00").getTime() / 1000);
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const t = (id: number, name: string, iso: string, weekStart: string) => ({
  id, slug: name.toLowerCase().replace(/ /g, "-"), name, startAt: at(iso), weekStart, city: "Ames", entrants: 8,
});

function stub(files: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const key = url.replace("/snapshots/", "");
    return key in files ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404 };
  }));
}
afterEach(() => vi.unstubAllGlobals());

const lastWeek = [
  t(1, "Ames Weekly 10", "2026-03-04T19:00:00-06:00", "2026-03-02"),
  t(2, "Cedar Rapids Smash", "2026-03-07T13:00:00-06:00", "2026-03-02"),
];
const older = t(3, "Old Tournament", "2026-02-18T19:00:00-06:00", "2026-02-16");
const upcoming = t(4, "Ames Weekly 12", "2026-03-18T19:00:00-05:00", "2026-03-16");
const thisWeekDone = t(5, "Earlier This Week", "2026-03-10T19:00:00-05:00", "2026-03-09");

describe("Tournaments list", () => {
  it("defaults to the latest completed Week and pins upcoming tournaments", async () => {
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: [upcoming, thisWeekDone, ...lastWeek, older] } });
    render(<TournamentsRoute pathname="/tournaments" search="" now={NOW} />);
    const upcomingSection = await screen.findByRole("region", { name: "Upcoming" });
    expect(within(upcomingSection).getByText("Ames Weekly 12")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: /Week of 2026-03-02/ });
    expect(within(list).getAllByRole("listitem").map((li) => within(li).getByRole("link").textContent)).toEqual(["Cedar Rapids Smash", "Ames Weekly 10"]);
    expect(screen.queryByText("Old Tournament")).toBeNull();
    expect(screen.queryByText("Earlier This Week")).toBeNull();
  });

  it("links rows by StartGG id plus cosmetic slug", async () => {
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: lastWeek } });
    render(<TournamentsRoute pathname="/tournaments" search="" now={NOW} />);
    expect(await screen.findByRole("link", { name: "Ames Weekly 10" })).toHaveAttribute("href", "/tournaments/1/ames-weekly-10");
  });

  it("searches names across all weeks, keeping the query in the URL state", async () => {
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: [upcoming, ...lastWeek, older] } });
    render(<TournamentsRoute pathname="/tournaments" search="?q=weekly" now={NOW} />);
    await screen.findByText("Ames Weekly 10");
    expect(screen.getByText("Ames Weekly 12")).toBeInTheDocument();
    expect(screen.queryByText("Cedar Rapids Smash")).toBeNull();
    expect(screen.getByRole("searchbox")).toHaveValue("weekly");
  });

  it("paginates 25 per page with links that preserve filters", async () => {
    const many = Array.from({ length: 30 }, (_, i) => t(100 + i, `Event ${String(i).padStart(2, "0")}`, "2026-03-04T19:00:00-06:00", "2026-03-02"));
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: many } });
    const { unmount } = render(<TournamentsRoute pathname="/tournaments" search="?q=event" now={NOW} />);
    await screen.findByText("Event 00");
    expect(screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/tournaments/1"))).toHaveLength(25);
    expect(screen.getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/tournaments?q=event&page=2");
    unmount();
    render(<TournamentsRoute pathname="/tournaments" search="?q=event&page=2" now={NOW} />);
    await screen.findByText("Event 25");
    expect(screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/tournaments/1"))).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/tournaments?q=event");
  });

  it("shows an empty state when nothing matches", async () => {
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: lastWeek } });
    render(<TournamentsRoute pathname="/tournaments" search="?q=zzz" now={NOW} />);
    expect(await screen.findByText("No tournaments found")).toBeInTheDocument();
  });
});

describe("Tournament page", () => {
  const snapshot = {
    id: 1, slug: "ames-weekly-10", name: "Ames Weekly 10", startAt: at("2026-03-04T19:00:00-06:00"),
    city: "Ames", venue: "Memorial Union", startggUrl: "https://www.start.gg/tournament/ames-weekly-10",
    standings: [
      { placement: 1, playerId: 501, gamerTag: "Alice", seed: 3, delta: 2 },
      { placement: 2, playerId: 502, gamerTag: "Bob", seed: 1, delta: -1 },
      { placement: 3, playerId: 503, gamerTag: "Cy", seed: null, delta: null },
    ],
  };

  it("shows details, standings with seed delta and a StartGG link", async () => {
    stub({ "tournaments/1.json": snapshot });
    render(<TournamentsRoute pathname="/tournaments/1/ames-weekly-10" search="" now={NOW} />);
    expect(await screen.findByRole("heading", { name: "Ames Weekly 10" })).toBeInTheDocument();
    expect(screen.getByText(/Memorial Union/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /StartGG/ })).toHaveAttribute("href", snapshot.startggUrl);
    const rows = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(rows).toEqual([
      ["1", "Alice", "3", "+2"],
      ["2", "Bob", "1", "-1"],
      ["3", "Cy", "—", "—"],
    ]);
  });

  it("ignores the cosmetic slug", async () => {
    stub({ "tournaments/1.json": snapshot });
    render(<TournamentsRoute pathname="/tournaments/1/some-other-slug" search="" now={NOW} />);
    expect(await screen.findByRole("heading", { name: "Ames Weekly 10" })).toBeInTheDocument();
  });

  it("shows not-found for an unknown or malformed id", async () => {
    stub({});
    const { unmount } = render(<TournamentsRoute pathname="/tournaments/999/nope" search="" now={NOW} />);
    expect(await screen.findByText(/couldn.t find that tournament/i)).toBeInTheDocument();
    unmount();
    render(<TournamentsRoute pathname="/tournaments/abc" search="" now={NOW} />);
    expect(await screen.findByText(/couldn.t find that tournament/i)).toBeInTheDocument();
  });
});
