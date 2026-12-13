export const STARTGG_URL = "https://api.start.gg/gql/alpha";

export class StartggError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "StartggError";
  }
}

export interface StartggClientOptions {
  token: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
  maxRequests?: number;
  windowMs?: number;
  maxRetries?: number;
  backoffMs?: number;
}

export interface StartggClient {
  query<T = unknown>(document: string, variables?: Record<string, unknown>): Promise<T>;
}

/** Thin GraphQL client: sliding-window pacing, retry with backoff on 429/5xx. The token is never logged. */
export function createStartggClient(opts: StartggClientOptions): StartggClient {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = opts.log ?? (() => {});
  const maxRequests = opts.maxRequests ?? 60;
  const windowMs = opts.windowMs ?? 60_000;
  const maxRetries = opts.maxRetries ?? 5;
  const backoffMs = opts.backoffMs ?? 1000;
  const sent: number[] = [];

  async function pace(): Promise<void> {
    for (;;) {
      const t = now();
      while (sent.length && sent[0] <= t - windowMs) sent.shift();
      if (sent.length < maxRequests) {
        sent.push(t);
        return;
      }
      await sleep(sent[0] + windowMs - t);
    }
  }

  async function query<T>(document: string, variables: Record<string, unknown> = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      await pace();
      const res = await doFetch(STARTGG_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.token}` },
        body: JSON.stringify({ query: document, variables }),
      });
      const retryable = res.status === 429 || res.status >= 500;
      if (retryable) {
        if (attempt >= maxRetries) throw new StartggError(`StartGG request failed with status ${res.status}`, res.status);
        const retryAfter = Number(res.headers.get("Retry-After"));
        const wait = retryAfter > 0 ? retryAfter * 1000 : backoffMs * 2 ** attempt;
        log(`StartGG ${res.status}; retry ${attempt + 1} in ${wait}ms`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) throw new StartggError(`StartGG request failed with status ${res.status}`, res.status);
      const body = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
      if (body.errors?.length) throw new StartggError(`StartGG error: ${body.errors.map((e) => e.message).join("; ")}`);
      return body.data as T;
    }
  }

  return { query };
}
