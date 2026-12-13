import { fireEvent, render, screen } from "@testing-library/react";
import { PlayersRoute } from "../src/players/PlayersRoute";
import { PlayerSearch } from "../src/players/PlayerSearch";
import { TournamentsRoute } from "../src/tournaments/TournamentsRoute";

function stub(files: Record<string, unknown>) {
  const fn = vi.fn(async (url: string) => {
    const key = url.replace("/snapshots/", "");
    return key in files ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404 };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
afterEach(() => vi.unstubAllGlobals());

const player = (over: object = {}) => ({
  id: 501, slug: "alice", gamerTag: "Alice", region: "Central", main: null, secondary: null,
  startggUrl: "https://www.start.gg/user/501", setsWon: 9, setsPlayed: 12, winRate: 0.75, tournaments: 2,
  bestPlacement: 1, firstYear: 2025,
  history: [{ tournamentId: 1, tournamentSlug: "ames-weekly-12", tournamentName: "Ames Weekly 12", startAt: 1_772_000_000, placement: 1, seed: 3 }],
  ...over,
});

describe("Player page", () => {
  it("shows tag, Region, StartGG link, career stats and tournament history, with no rank", async () => {
    stub({ "players/501.json": player() });
    render(<PlayersRoute pathname="/players/501/alice" />);
    expect(await screen.findByRole("heading", { name: "Alice" })).toBeInTheDocument();
    expect(screen.getByText(/Central/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /StartGG/ })).toHaveAttribute("href", "https://www.start.gg/user/501");
    expect(screen.getByText("75.0%")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ames Weekly 12" })).toHaveAttribute("href", "/tournaments/1/ames-weekly-12");
    expect(screen.queryByText(/rank/i)).toBeNull();
    expect(screen.queryByText(/low sample/i)).toBeNull();
  });

  it("shows the Region by name, not slug", async () => {
    stub({
      "players/501.json": player({ region: "central-iowa" }),
      "regions/index.json": { schemaVersion: 1, regions: [{ slug: "central-iowa", name: "Central Iowa" }] },
    });
    render(<PlayersRoute pathname="/players/501/alice" />);
    expect(await screen.findByText(/Region: Central Iowa/)).toBeInTheDocument();
    expect(screen.queryByText(/central-iowa/)).toBeNull();
  });

  it("notes a low sample under 10 sets and shows main/secondary when known", async () => {
    stub({ "players/501.json": player({ main: "Fox", secondary: "Falco", setsPlayed: 9 }) });
    render(<PlayersRoute pathname="/players/501/alice" />);
    expect(await screen.findByText(/low sample/i)).toBeInTheDocument();
    expect(screen.getByText(/Fox/)).toBeInTheDocument();
    expect(screen.getByText(/Falco/)).toBeInTheDocument();
  });

  it("shows a friendly not-found for an unknown player", async () => {
    stub({});
    render(<PlayersRoute pathname="/players/999/nobody" />);
    expect(await screen.findByText(/couldn.t find that player/i)).toBeInTheDocument();
  });
});

describe("Tournament attendee links", () => {
  it("links in-state attendees to Player pages and leaves out-of-state unlinked", async () => {
    stub({
      "tournaments/1.json": {
        id: 1, slug: "t", name: "T", startAt: 1_772_000_000, city: null, venue: null, startggUrl: "https://x",
        standings: [
          { placement: 1, playerId: 501, gamerTag: "Alice", seed: 1, delta: 0, iowaPlayer: true },
          { placement: 2, playerId: 502, gamerTag: "Bob", seed: 2, delta: 0, iowaPlayer: false },
        ],
      },
    });
    render(<TournamentsRoute pathname="/tournaments/1/t" search="" now={1_772_100_000} />);
    expect(await screen.findByRole("link", { name: "Alice" })).toHaveAttribute("href", "/players/501/alice");
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bob" })).toBeNull();
  });
});

describe("Header player search", () => {
  const index = { schemaVersion: 1, players: [
    { id: 501, slug: "alice", gamerTag: "Alice", region: null },
    { id: 502, slug: "alien", gamerTag: "Alien", region: null },
    { id: 503, slug: "bob", gamerTag: "Bob", region: null },
  ] };

  it("filters Iowa Player tags client-side with no network call per keystroke", async () => {
    const fetchFn = stub({ "players/index.json": index });
    render(<PlayerSearch />);
    const box = screen.getByRole("searchbox", { name: /search players/i });
    fireEvent.change(box, { target: { value: "a" } });
    expect(await screen.findByRole("link", { name: "Alice" })).toHaveAttribute("href", "/players/501/alice");
    fireEvent.change(box, { target: { value: "ali" } });
    fireEvent.change(box, { target: { value: "alie" } });
    expect(await screen.findByRole("link", { name: "Alien" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Alice" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bob" })).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
