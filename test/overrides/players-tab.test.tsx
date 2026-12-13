import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PlayersTab } from "../../src/app/admin/PlayersTab";

const ROWS = (o: Partial<Record<string, string | null>> = {}) => ({
  main: { derived: null, basis: "No StartGG character data", override: o.main ?? null, effective: o.main ?? null },
  secondary: { derived: null, basis: "No StartGG character data", override: null, effective: null },
  region: { derived: "ames", basis: "StartGG location", override: null, effective: "ames" },
});
const detail = (o = {}, publish: any = { pending: false, state: "idle" }, history: any[] = []) => ({
  id: 501, gamerTag: "Alice", note: "", rows: ROWS(o), history, publish,
  roster: ["Fox", "Marth"], regions: [{ slug: "ames", name: "Ames" }, { slug: "quad-cities", name: "Quad Cities" }],
});

function mockApi(handlers: (method: string, url: string, body: any) => unknown) {
  const calls: Array<{ method: string; url: string; body: any }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    const method = init.method ?? "GET";
    calls.push({ method, url, body });
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    return { ok: true, status: 200, json: async () => handlers(method, url, body) } as Response;
  }));
  return calls;
}
const open = async () => {
  render(<PlayersTab token="tok" apiUrl="https://api.test" pollMs={5} />);
  fireEvent.change(screen.getByRole("searchbox", { name: /search players/i }), { target: { value: "ali" } });
  fireEvent.click(await screen.findByRole("button", { name: /Alice/ }));
  await screen.findByText(/StartGG location/);
};

afterEach(() => vi.unstubAllGlobals());

describe("Admin Players tab", () => {
  it("searches with the Override and no-Region filters", async () => {
    const calls = mockApi((_m, url) => (url.includes("/players?") ? { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: false }] } : detail()));
    render(<PlayersTab token="tok" apiUrl="https://api.test" pollMs={5} />);
    fireEvent.click(screen.getByLabelText("Has an Override"));
    fireEvent.click(screen.getByLabelText("No Region"));
    fireEvent.change(screen.getByRole("searchbox", { name: /search players/i }), { target: { value: "ali" } });
    await screen.findByRole("button", { name: /Alice/ });
    const last = calls.at(-1)!.url;
    expect(last).toContain("q=ali");
    expect(last).toContain("hasOverride=1");
    expect(last).toContain("noRegion=1");
  });

  it("shows derived value and basis, override and effective value, with fixed dropdowns", async () => {
    mockApi((_m, url) => (url.includes("/players?") ? { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: false }] } : detail({ main: "Fox" })));
    await open();
    const main = screen.getByRole("group", { name: "Main" });
    expect(main).toHaveTextContent("No StartGG character data");
    expect(within(main).getByLabelText("Override")).toHaveValue("Fox");
    const options = within(screen.getByRole("group", { name: "Region" }).querySelector("select")!).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["Ames", "Quad Cities"]));
    expect(within(main).getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["Fox", "Marth"]));
  });

  it("Saved, then Publishing..., then Published", async () => {
    let polls = 0;
    const calls = mockApi((m, url) => {
      if (url.includes("/players?")) return { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: false }] };
      if (m === "PUT") return { changed: true, publish: { pending: true, state: "idle" } };
      if (url.endsWith("/rebuild")) return ++polls < 3 ? { pending: true, state: "publishing" } : { pending: false, state: "idle" };
      return detail();
    });
    await open();
    const main = screen.getByRole("group", { name: "Main" });
    fireEvent.change(within(main).getByLabelText("Override"), { target: { value: "Marth" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "why" } });
    fireEvent.click(within(main).getByRole("button", { name: "Set" }));
    await screen.findByText("Saved");
    await screen.findByText("Publishing...");
    await screen.findByText("Published");
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ url: "https://api.test/players/501/overrides/main", body: { value: "Marth", note: "why" } });
  });

  it("Clear calls DELETE", async () => {
    const calls = mockApi((m, url) => {
      if (url.includes("/players?")) return { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: true }] };
      if (m === "DELETE") return { changed: true, publish: { pending: false, state: "idle" } };
      return detail({ main: "Fox" });
    });
    await open();
    fireEvent.click(within(screen.getByRole("group", { name: "Main" })).getByRole("button", { name: "Clear" }));
    await screen.findByText("Saved");
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/players/501/overrides/main"))).toBe(true);
  });

  it("on rebuild failure shows 'Saved, not yet published' with Retry", async () => {
    let retried = false;
    const calls = mockApi((m, url) => {
      if (url.includes("/players?")) return { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: false }] };
      if (m === "PUT") return { changed: true, publish: { pending: true, state: "idle" } };
      if (m === "POST") { retried = true; return { pending: true, state: "publishing" }; }
      if (url.endsWith("/rebuild")) return retried ? { pending: false, state: "idle" } : { pending: true, state: "failed", error: "S3 down" };
      return detail();
    });
    await open();
    fireEvent.change(within(screen.getByRole("group", { name: "Main" })).getByLabelText("Override"), { target: { value: "Fox" } });
    fireEvent.click(within(screen.getByRole("group", { name: "Main" })).getByRole("button", { name: "Set" }));
    await screen.findByText("Saved, not yet published");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Published");
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/rebuild"))).toBe(true);
  });

  it("lists the append-only history", async () => {
    mockApi((_m, url) =>
      url.includes("/players?")
        ? { players: [{ id: 501, gamerTag: "Alice", region: "ames", iowaPlayer: true, hasOverride: true }] }
        : detail({}, undefined, [{ at: Date.UTC(2026, 2, 4, 12), field: "main", old: null, new: "Fox" }]),
    );
    await open();
    const history = screen.getByRole("list", { name: "History" });
    expect(history).toHaveTextContent("main");
    expect(history).toHaveTextContent("Fox");
    expect(history).toHaveTextContent("2026-03-04");
  });
});
