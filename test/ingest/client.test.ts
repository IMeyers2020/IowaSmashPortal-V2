import { createStartggClient, StartggError } from "../../src/ingest/client";

const TOKEN = "secret-token-abc123";

function harness(responses: Array<{ status: number; body?: unknown; headers?: Record<string, string> }>) {
  let clock = 0;
  const sleeps: number[] = [];
  const calls: Array<{ at: number; init: RequestInit }> = [];
  let i = 0;
  const fetchFn = vi.fn(async (_url: string, init: RequestInit) => {
    calls.push({ at: clock, init });
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(JSON.stringify(r.body ?? { data: { ok: true } }), {
      status: r.status,
      headers: r.headers,
    });
  });
  const logs: string[] = [];
  const client = createStartggClient({
    token: TOKEN,
    fetch: fetchFn as unknown as typeof fetch,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    log: (m) => logs.push(m),
  });
  return { client, calls, sleeps, logs, fetchFn };
}

describe("StartGG client", () => {
  it("sends a Bearer token and returns data", async () => {
    const h = harness([{ status: 200, body: { data: { hello: 1 } } }]);
    expect(await h.client.query("{ x }")).toEqual({ hello: 1 });
    expect((h.calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("paces to 60 requests per 60 seconds", async () => {
    const h = harness([{ status: 200 }]);
    for (let n = 0; n < 61; n++) await h.client.query("{ x }");
    // the 61st request had to wait for the first to leave the window
    expect(h.calls[60].at).toBeGreaterThanOrEqual(60_000);
    expect(h.calls[59].at).toBeLessThan(60_000);
  });

  it("retries 429 then 5xx with exponential backoff, then succeeds", async () => {
    const h = harness([{ status: 429 }, { status: 503 }, { status: 200, body: { data: { ok: 1 } } }]);
    expect(await h.client.query("{ x }")).toEqual({ ok: 1 });
    expect(h.fetchFn).toHaveBeenCalledTimes(3);
    expect(h.sleeps).toEqual([1000, 2000]);
  });

  it("honours Retry-After on 429", async () => {
    const h = harness([{ status: 429, headers: { "Retry-After": "7" } }, { status: 200 }]);
    await h.client.query("{ x }");
    expect(h.sleeps).toEqual([7000]);
  });

  it("gives up after repeated failures without leaking the token", async () => {
    const h = harness([{ status: 500 }]);
    const err: any = await h.client.query("{ x }").catch((e) => e);
    expect(err).toBeInstanceOf(StartggError);
    expect(String(err.message)).not.toContain(TOKEN);
    expect(JSON.stringify(h.logs)).not.toContain(TOKEN);
    expect(h.fetchFn).toHaveBeenCalledTimes(6);
  });

  it("does not retry other 4xx and surfaces GraphQL errors", async () => {
    const h = harness([{ status: 401 }]);
    await expect(h.client.query("{ x }")).rejects.toThrow(StartggError);
    expect(h.fetchFn).toHaveBeenCalledTimes(1);
    const g = harness([{ status: 200, body: { errors: [{ message: "bad query" }] } }]);
    await expect(g.client.query("{ x }")).rejects.toThrow("bad query");
  });
});
