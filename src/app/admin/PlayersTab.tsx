"use client";

import { useEffect, useRef, useState } from "react";
import type { HistoryEntry, OverrideField } from "../../overrides/model";
import type { AdminPlayerRow, EditorRow } from "../../overrides/admin-players";

interface Publish {
  pending: boolean;
  state: "idle" | "publishing" | "failed";
  error?: string;
}
interface Detail {
  id: number;
  gamerTag: string;
  note: string;
  rows: Record<OverrideField, EditorRow>;
  history: HistoryEntry[];
  roster: string[];
  regions: Array<{ slug: string; name: string }>;
  publish: Publish;
}
type Banner = "saved" | "publishing" | "published" | "failed" | null;

const LABELS: Record<OverrideField, string> = { main: "Main", secondary: "Secondary", region: "Region" };
const FIELD_ORDER: OverrideField[] = ["main", "secondary", "region"];
export const ADMIN_API_URL = process.env.NEXT_PUBLIC_ADMIN_API_URL ?? "";

export function PlayersTab({ token, apiUrl = ADMIN_API_URL, pollMs = 2000 }: { token: string; apiUrl?: string; pollMs?: number }) {
  const [text, setText] = useState("");
  const [hasOverride, setHasOverride] = useState(false);
  const [noRegion, setNoRegion] = useState(false);
  const [results, setResults] = useState<AdminPlayerRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<OverrideField, string>>>({});
  const [note, setNote] = useState("");
  const [banner, setBanner] = useState<Banner>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${apiUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  useEffect(() => {
    if (!apiUrl) return;
    const params = new URLSearchParams({ q: text });
    if (hasOverride) params.set("hasOverride", "1");
    if (noRegion) params.set("noRegion", "1");
    let live = true;
    api("GET", `/players?${params}`).then((d) => live && setResults(d.players)).catch(() => live && setResults([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, hasOverride, noRegion]);
  useEffect(() => () => clearTimeout(poll.current), []);

  async function load(id: number) {
    const d: Detail = await api("GET", `/players/${id}`);
    setDetail(d);
    setNote(d.note);
    setDrafts({});
    setBanner(null);
    return d;
  }

  /** Polls rebuild status until the Snapshot is live or the rebuild fails. */
  function watch() {
    clearTimeout(poll.current);
    poll.current = setTimeout(async () => {
      try {
        const s: Publish = await api("GET", "/rebuild");
        if (s.state === "failed") return setBanner("failed");
        if (!s.pending) return setBanner("published");
        setBanner("publishing");
      } catch {
        return setBanner("failed");
      }
      watch();
    }, pollMs);
  }

  async function save(field: OverrideField, value: string | null) {
    if (!detail) return;
    try {
      const out =
        value === null
          ? await api("DELETE", `/players/${detail.id}/overrides/${field}`, { note })
          : await api("PUT", `/players/${detail.id}/overrides/${field}`, { value, note });
      await load(detail.id);
      setBanner("saved");
      if (out.changed) watch();
    } catch {
      setBanner(null);
    }
  }

  async function retry() {
    setBanner("publishing");
    try {
      await api("POST", "/rebuild");
    } catch {
      return setBanner("failed");
    }
    watch();
  }

  return (
    <div>
      <input type="search" role="searchbox" aria-label="Search players" placeholder="Search all players by tag" value={text} onChange={(e) => setText(e.target.value)} />
      <label>
        <input type="checkbox" checked={hasOverride} onChange={(e) => setHasOverride(e.target.checked)} /> Has an Override
      </label>
      <label>
        <input type="checkbox" checked={noRegion} onChange={(e) => setNoRegion(e.target.checked)} /> No Region
      </label>
      <ul aria-label="Players">
        {results.map((p) => (
          <li key={p.id}>
            <button onClick={() => load(p.id)}>
              {p.gamerTag}
              {p.iowaPlayer ? "" : " (not an Iowa Player)"}
              {p.hasOverride ? " *" : ""}
            </button>
          </li>
        ))}
      </ul>

      {detail && (
        <section aria-label="Player editor">
          <h3>{detail.gamerTag}</h3>
          {FIELD_ORDER.map((field) => {
            const row = detail.rows[field];
            const options = field === "region" ? detail.regions.map((r) => ({ value: r.slug, label: r.name })) : detail.roster.map((c) => ({ value: c, label: c }));
            const label = (v: string | null) => (v == null ? "none" : (options.find((o) => o.value === v)?.label ?? v));
            const draft = drafts[field] ?? row.override ?? "";
            return (
              <fieldset key={field} role="group" aria-label={LABELS[field]}>
                <legend>{LABELS[field]}</legend>
                <p>
                  StartGG: {label(row.derived)} ({row.basis}). Override: {label(row.override)}. Effective: {label(row.effective)}.
                </p>
                <label>
                  Override
                  <select value={draft} onChange={(e) => setDrafts({ ...drafts, [field]: e.target.value })}>
                    <option value="">Choose...</option>
                    {options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={!draft} onClick={() => save(field, draft)}>
                  Set
                </button>
                <button disabled={!row.override} onClick={() => save(field, null)}>
                  Clear
                </button>
              </fieldset>
            );
          })}
          <label>
            Note
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {banner === "saved" && <p role="status">Saved</p>}
          {banner === "publishing" && <p role="status">Publishing...</p>}
          {banner === "published" && <p role="status">Published</p>}
          {banner === "failed" && (
            <p role="status">
              Saved, not yet published <button onClick={retry}>Retry</button>
            </p>
          )}
          <h4>History</h4>
          <ul aria-label="History">
            {[...detail.history].reverse().map((h, i) => (
              <li key={i}>
                {new Date(h.at).toISOString().slice(0, 19).replace("T", " ")} {h.field}: {h.old ?? "none"} to {h.new ?? "none"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
