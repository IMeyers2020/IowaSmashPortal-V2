import { render, screen } from "@testing-library/react";
import { RankingsRoute } from "../src/rankings/RankingsRoute";
import { RegionsRoute } from "../src/regions/RegionsRoute";

const regions = { "regions/index.json": { schemaVersion: 1, regions: [{ slug: "ames", name: "Ames" }, { slug: "dubuque", name: "Dubuque" }] } };
const snap = (scope: string, period: string, tags: string[], year: number | null = 2026) => ({
  schemaVersion: 1, scope, period, year, asOf: "2026-03-10T10:00:00.000Z",
  entries: tags.map((gamerTag, i) => ({ rank: i + 1, id: 500 + i, slug: gamerTag.toLowerCase(), gamerTag, region: null, winRate: 0.75 - i / 10, setsWon: 15 - i, setsPlayed: 20, })),
});
const files = {
  ...regions,
  "rankings/statewide/this-year.json": snap("statewide", "this-year", ["Alice", "Bob"]),
  "rankings/statewide/last-year.json": snap("statewide", "last-year", ["Zoe"], 2025),
  "rankings/statewide/all-time.json": snap("statewide", "all-time", ["Old"], null),
  "rankings/ames/this-year.json": snap("ames", "this-year", ["Cy"]),
};
function stub(f: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const key = url.replace("/snapshots/", "");
    return key in f ? { ok: true, status: 200, json: async () => f[key] } : { ok: false, status: 404 };
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe("Rankings page", () => {
  it("defaults to statewide this year, labelled 'as of' and 'Iowa events only'", async () => {
    stub(files);
    render(<RankingsRoute search="" />);
    expect(await screen.findByRole("link", { name: "Alice" })).toHaveAttribute("href", "/players/500/alice");
    expect(screen.getByText(/as of/i).textContent).toContain("Mar 10, 2026");
    expect(screen.getByText(/iowa events only/i)).toBeInTheDocument();
    expect(screen.getByText("75.0%")).toBeInTheDocument();
    expect(screen.getByLabelText("Scope")).toHaveValue("statewide");
    expect(screen.getByLabelText("Period")).toHaveValue("this-year");
  });

  it("reads scope and period from the URL and offers every Region", async () => {
    stub(files);
    render(<RankingsRoute search="?scope=ames" />);
    expect(await screen.findByRole("link", { name: "Cy" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Alice" })).toBeNull();
    expect(screen.getByRole("option", { name: "Dubuque" })).toBeInTheDocument();
    expect(screen.getByLabelText("Scope")).toHaveValue("ames");
  });

  it("period selector shows last year and all-time lists", async () => {
    stub(files);
    const { unmount } = render(<RankingsRoute search="?period=last-year" />);
    expect(await screen.findByRole("link", { name: "Zoe" })).toBeInTheDocument();
    unmount();
    render(<RankingsRoute search="?period=all-time" />);
    expect(await screen.findByRole("link", { name: "Old" })).toBeInTheDocument();
  });

  it("selectors are a GET form so choices live in the URL", async () => {
    stub(files);
    render(<RankingsRoute search="" />);
    await screen.findByRole("link", { name: "Alice" });
    const form = screen.getByLabelText("Scope").closest("form")!;
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/rankings");
  });

  it("falls back to statewide this year for unknown params and says when empty", async () => {
    stub({ ...files, "rankings/statewide/this-year.json": snap("statewide", "this-year", []) });
    render(<RankingsRoute search="?scope=nope&period=bad" />);
    expect(await screen.findByText(/no ranked players/i)).toBeInTheDocument();
  });
});

describe("Region page rankings", () => {
  it("shows the full ranked list for this year", async () => {
    stub({ ...files, "tournaments/index.json": { schemaVersion: 1, tournaments: [] } });
    render(<RegionsRoute pathname="/regions/ames" />);
    expect(await screen.findByRole("link", { name: "Cy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /rankings/i })).toBeInTheDocument();
    expect(screen.getByText(/iowa events only/i)).toBeInTheDocument();
  });
});
