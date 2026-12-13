"use client";

import { useEffect, useState } from "react";
import { RankingsRoute } from "../../rankings/RankingsRoute";

export function RankingsClient() {
  const [search, setSearch] = useState<string | null>(null);
  useEffect(() => setSearch(window.location.search), []);
  if (search === null) return <main><p>Loading…</p></main>;
  return <RankingsRoute search={search} />;
}
