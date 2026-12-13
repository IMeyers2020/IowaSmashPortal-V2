"use client";

import { useEffect, useState } from "react";
import { WeeklyRoute } from "../../weekly/WeeklyRoute";

export function WeeklyClient() {
  const [search, setSearch] = useState<string | null>(null);
  useEffect(() => setSearch(window.location.search), []);
  if (search === null) return <main><p>Loading…</p></main>;
  return <WeeklyRoute search={search} />;
}
