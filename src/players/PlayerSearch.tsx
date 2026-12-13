"use client";

import { useRef, useState } from "react";
import type { PlayerIndexEntry } from "../snapshots/build";

const MAX_RESULTS = 8;

/** Header search: loads the players index once, then filters in memory (no request per keystroke). */
export function PlayerSearch() {
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<PlayerIndexEntry[]>([]);
  const requested = useRef(false);

  function load() {
    if (requested.current) return;
    requested.current = true;
    fetch("/snapshots/players/index.json")
      .then((res) => (res.ok ? res.json() : { players: [] }))
      .then((d: { players: PlayerIndexEntry[] }) => setPlayers(d.players))
      .catch(() => (requested.current = false));
  }

  const q = query.trim().toLowerCase();
  const results = q ? players.filter((p) => p.gamerTag.toLowerCase().includes(q)).slice(0, MAX_RESULTS) : [];
  return (
    <div role="search">
      <input
        type="search"
        aria-label="Search players"
        placeholder="Search players"
        value={query}
        onFocus={load}
        onChange={(e) => {
          load();
          setQuery(e.target.value);
        }}
      />
      {results.length > 0 && (
        <ul>
          {results.map((p) => (
            <li key={p.id}>
              <a href={`/players/${p.id}/${p.slug}`}>{p.gamerTag}</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
