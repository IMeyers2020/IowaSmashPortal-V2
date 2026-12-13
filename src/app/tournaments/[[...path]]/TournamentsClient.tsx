"use client";

import { useEffect, useState } from "react";
import { TournamentsRoute } from "../../../tournaments/TournamentsRoute";

/** The static export only pre-renders /tournaments; CloudFront serves it for deeper paths, so read the real URL here. */
export function TournamentsClient() {
  const [loc, setLoc] = useState<{ pathname: string; search: string } | null>(null);
  useEffect(() => setLoc({ pathname: window.location.pathname.replace(/\/+$/, "") || "/", search: window.location.search }), []);
  if (!loc) return <main><p>Loading…</p></main>;
  return <TournamentsRoute pathname={loc.pathname} search={loc.search} now={Math.floor(Date.now() / 1000)} />;
}
