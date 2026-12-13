import { render, screen, within, fireEvent } from "@testing-library/react";
import { WeeklyRoute } from "../src/weekly/WeeklyRoute";
import { TournamentsRoute } from "../src/tournaments/TournamentsRoute";

function stub(files: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const key = url.replace("/snapshots/", "");
    return key in files ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404 };
  }));
}
afterEach(() => vi.unstubAllGlobals());

const index = { schemaVersion: 1, weeks: ["2026-02-23", "2026-03-02", "2026-03-09"], currentWeek: "2026-03-09", latestCompleted: "2026-03-02" };
const up = (gap: number, region: string | null, winner: string) => ({
  setId: `${winner}`, gap, round: 1, eventName: "Singles", tournamentId: 1, tournamentSlug: "t1", tournamentName: "Ames Weekly", region,
  winner: { playerId: 1, gamerTag: winner, seed: 10 }, loser: { playerId: 2, gamerTag: "Loser", seed: 1 },
});
const week = (over = {}) => ({
  schemaVersion: 1, weekStart: "2026-03-02", inProgress: false,
  tournaments: [{ id: 1, slug: "t1", name: "Ames Weekly", region: "ames", startAt: 0 }],
  winners: [{ tournamentId: 1, tournamentSlug: "t1", tournamentName: "Ames Weekly", region: "ames", eventName: "Singles", entrants: 12, playerId: 5, gamerTag: "Champ" }],
  upsets: [up(9, "ames", "Alpha"), up(8, null, "Online"), up(7, "cr", "Gamma"), up(6, "ames", "Delta"), up(5, "ames", "Eps"), up(4, "ames", "Zeta")],
  ...over,
});
const regions = { regions: [{ slug: "ames", name: "Ames" }, { slug: "cr", name: "Cedar Rapids" }] };

describe("Weekly Stats", () => {
  it("defaults to the latest completed Week and shows winners plus biggest Upset and 4 runners-up", async () => {
    stub({ "weeks/index.json": index, "weeks/2026-03-02.json": week(), "regions/index.json": regions });
    render(<WeeklyRoute search="" />);
    expect(await screen.findByRole("heading", { name: /Week of 2026-03-02/ })).toBeInTheDocument();
    expect(screen.getByText("Champ")).toBeInTheDocument();
    const ups = screen.getByRole("region", { name: "Upsets" });
    expect(within(ups).getAllByRole("listitem")).toHaveLength(5);
    expect(within(ups).queryByText(/Zeta/)).toBeNull();
    expect(screen.queryByText(/in progress/i)).toBeNull();
  });

  it("links previous and next Weeks", async () => {
    stub({ "weeks/index.json": index, "weeks/2026-03-02.json": week(), "regions/index.json": regions });
    render(<WeeklyRoute search="" />);
    expect(await screen.findByRole("link", { name: "Previous week" })).toHaveAttribute("href", "/weekly?week=2026-02-23");
    expect(screen.getByRole("link", { name: "Next week" })).toHaveAttribute("href", "/weekly?week=2026-03-09");
  });

  it("marks an in-progress Week and says winners are withheld", async () => {
    stub({ "weeks/index.json": index, "weeks/2026-03-09.json": week({ weekStart: "2026-03-09", inProgress: true, winners: [] }), "regions/index.json": regions });
    render(<WeeklyRoute search="?week=2026-03-09" />);
    expect(await screen.findByText(/in progress/i)).toBeInTheDocument();
    expect(screen.getByText(/winners will appear once the Week is final/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next week" })).toBeNull();
  });

  it("filters by Region client-side; Region-less tournaments appear statewide only", async () => {
    stub({ "weeks/index.json": index, "weeks/2026-03-02.json": week(), "regions/index.json": regions });
    render(<WeeklyRoute search="" />);
    await screen.findByText("Champ");
    expect(screen.getByText(/Online/)).toBeInTheDocument();
    await screen.findByRole("option", { name: "Ames" });
    fireEvent.change(screen.getByLabelText("Region"), { target: { value: "ames" } });
    const ups = screen.getByRole("region", { name: "Upsets" });
    expect(within(ups).queryByText(/Online/)).toBeNull();
    expect(within(ups).queryByText(/Gamma/)).toBeNull();
    expect(within(ups).getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("Alpha"), expect.stringContaining("Zeta")]),
    );
  });

  it("shows explicit empty states for a quiet Week", async () => {
    stub({ "weeks/index.json": index, "weeks/2026-02-23.json": week({ weekStart: "2026-02-23", tournaments: [], winners: [], upsets: [] }), "regions/index.json": regions });
    render(<WeeklyRoute search="?week=2026-02-23" />);
    expect(await screen.findByText("No qualifying tournaments this week")).toBeInTheDocument();
    expect(screen.getByText("No upsets this week")).toBeInTheDocument();
  });

  it("shows an unavailable message when there is no weekly data", async () => {
    stub({});
    render(<WeeklyRoute search="" />);
    expect(await screen.findByText(/Weekly stats are unavailable/)).toBeInTheDocument();
  });
});

describe("Tournament page upsets", () => {
  it("shows the tournament's top Upsets", async () => {
    stub({ "tournaments/7.json": { id: 7, slug: "t", name: "Big One", startAt: 0, city: null, region: null, venue: null, startggUrl: "x", standings: [], upsets: [up(9, null, "Alpha")] }, "regions/index.json": regions });
    render(<TournamentsRoute pathname="/tournaments/7/t" search="" now={0} />);
    const sec = await screen.findByRole("region", { name: "Upsets" });
    expect(within(sec).getByText(/Alpha/)).toBeInTheDocument();
    expect(within(sec).getByText(/\+9/)).toBeInTheDocument();
  });
});
