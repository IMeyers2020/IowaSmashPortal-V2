import { render, screen } from "@testing-library/react";
import { Home } from "../src/app/Home";

function stubManifest(manifest: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      expect(url).toBe("/snapshots/manifest.json");
      return { ok: true, json: async () => manifest };
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("Home page", () => {
  it("shows the manifest's data-updated time in the footer", async () => {
    stubManifest({ schemaVersion: 1, dataUpdatedAt: "2026-03-14T18:30:00Z" });
    render(<Home />);
    const footer = await screen.findByRole("contentinfo");
    expect(footer).toHaveTextContent("Data updated");
    expect(footer).toHaveTextContent("Mar 14, 2026");
  });

  it("says the data time is unavailable when the manifest cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 })));
    render(<Home />);
    expect(await screen.findByRole("contentinfo")).toHaveTextContent("Data update time unavailable");
  });
});
