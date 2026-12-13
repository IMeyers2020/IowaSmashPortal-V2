import { render, screen, within } from "@testing-library/react";
import { TournamentsRoute } from "../src/tournaments/TournamentsRoute";
import { RegionsNav, RegionsRoute } from "../src/regions/RegionsRoute";

// "Now" is Wed 2026-03-11 12:00 Central. Latest completed Week = Mon 2026-03-02.
const NOW = Math.floor(new Date("2026-03-11T12:00:00-05:00").getTime() / 1000);
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const t = (id: number, name: string, iso: string, weekStart: string) => ({
  id, slug: name.toLowerCase().replace(/ /g, "-"), name, startAt: at(iso), weekStart, city: "Ames", region: "ames", entrants: 8,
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

  it("pins a tournament happening today (Central) as upcoming even if it already started", async () => {
    const today = t(6, "Today Weekly", "2026-03-11T09:00:00-05:00", "2026-03-09");
    stub({ "tournaments/index.json": { schemaVersion: 1, tournaments: [today, ...lastWeek] } });
    render(<TournamentsRoute pathname="/tournaments" search="" now={NOW} />);
    const upcomingSection = await screen.findByRole("region", { name: "Upcoming" });
    expect(within(upcomingSection).getByText("Today Weekly")).toBeInTheDocument();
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

describe("Tournaments filters", () => {
  const dm = { ...t(7, "Des Moines Showdown", "2026-02-20T19:00:00-06:00", "2026-02-16"), region: "des-moines-metro" };
  const online = { ...t(8, "Online Cup", "2026-01-10T19:00:00-06:00", "2026-01-05"), region: null };
  const all = {
    "tournaments/index.json": { schemaVersion: 1, tournaments: [...lastWeek, older, dm, online] },
    "regions/index.json": { schemaVersion: 1, regions: [{ slug: "des-moines-metro", name: "Des Moines Metro" }] },
  };

  it("filters by Region across all weeks and keeps it in pagination/URL state", async () => {
    stub(all);
    render(<TournamentsRoute pathname="/tournaments" search="?region=des-moines-metro" now={NOW} />);
    await screen.findByText("Des Moines Showdown");
    expect(screen.queryByText("Ames Weekly 10")).toBeNull();
    await screen.findByRole("option", { name: "Des Moines Metro" });
    expect(screen.getByLabelText("Region")).toHaveValue("des-moines-metro");
  });

  it("filters by an inclusive date range", async () => {
    stub(all);
    render(<TournamentsRoute pathname="/tournaments" search="?from=2026-02-18&to=2026-02-20" now={NOW} />);
    await screen.findByText("Des Moines Showdown");
    expect(screen.getByText("Old Tournament")).toBeInTheDocument();
    expect(screen.queryByText("Online Cup")).toBeNull();
    expect(screen.queryByText("Ames Weekly 10")).toBeNull();
    expect(screen.getByLabelText("From")).toHaveValue("2026-02-18");
  });

  it("clamps the start of the range to 2023-01-01", async () => {
    stub(all);
    render(<TournamentsRoute pathname="/tournaments" search="?from=2020-01-01" now={NOW} />);
    await screen.findByText("Online Cup");
    expect(screen.getByLabelText("From")).toHaveAttribute("min", "2023-01-01");
    expect(screen.getByLabelText("From")).toHaveValue("2023-01-01");
  });

  it("lists Regions in the filter, loaded from the Regions snapshot", async () => {
    stub(all);
    render(<TournamentsRoute pathname="/tournaments" search="?q=a" now={NOW} />);
    expect(await screen.findByRole("option", { name: "Des Moines Metro" })).toHaveValue("des-moines-metro");
  });
});

describe("Regions", () => {
  const regions = { "regions/index.json": { schemaVersion: 1, regions: [{ slug: "ames", name: "Ames" }, { slug: "dubuque", name: "Dubuque" }] } };

  it("nav lists every Region linking to its page", async () => {
    stub(regions);
    render(<RegionsNav />);
    expect(await screen.findByRole("link", { name: "Dubuque" })).toHaveAttribute("href", "/regions/dubuque");
    expect(screen.getByRole("link", { name: "Ames" })).toHaveAttribute("href", "/regions/ames");
  });

  it("Region page shows its 10 most recent tournaments and a see-all link", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...t(200 + i, `Ames Event ${i}`, `2026-02-${String(i + 1).padStart(2, "0")}T19:00:00-06:00`, "2026-02-02"), region: "ames" }));
    const other = { ...t(300, "Dubuque Open", "2026-03-01T19:00:00-06:00", "2026-02-23"), region: "dubuque" };
    stub({ ...regions, "tournaments/index.json": { schemaVersion: 1, tournaments: [...many, other] } });
    render(<RegionsRoute pathname="/regions/ames" />);
    expect(await screen.findByRole("heading", { name: "Ames" })).toBeInTheDocument();
    const items = await screen.findAllByRole("listitem");
    const names = items.map((li) => li.textContent ?? "").filter((x) => x.includes("Ames Event"));
    expect(names).toHaveLength(10);
    expect(names[0]).toContain("Ames Event 11");
    expect(screen.queryByText("Dubuque Open")).toBeNull();
    expect(screen.getByRole("link", { name: /see all/i })).toHaveAttribute("href", "/tournaments?region=ames");
  });

  it("shows not-found for an unknown Region", async () => {
    stub(regions);
    render(<RegionsRoute pathname="/regions/nope" />);
    expect(await screen.findByText(/couldn.t find that region/i)).toBeInTheDocument();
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

  it("shows the tournament's Region by name, not slug", async () => {
    stub({
      "tournaments/1.json": { ...snapshot, region: "central-iowa" },
      "regions/index.json": { schemaVersion: 1, regions: [{ slug: "central-iowa", name: "Central Iowa" }] },
    });
    render(<TournamentsRoute pathname="/tournaments/1/ames-weekly-10" search="" now={NOW} />);
    expect(await screen.findByText(/Central Iowa/)).toBeInTheDocument();
    expect(screen.queryByText(/central-iowa/)).toBeNull();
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
