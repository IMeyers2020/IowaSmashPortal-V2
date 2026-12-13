"use client";

import { useEffect, useState } from "react";
import { PlayersRoute } from "../../../players/PlayersRoute";

/** The static export only pre-renders /players; CloudFront serves it for deeper paths, so read the real URL here. */
export function PlayersClient() {
  const [pathname, setPathname] = useState<string | null>(null);
  useEffect(() => setPathname(window.location.pathname.replace(/\/+$/, "") || "/"), []);
  if (!pathname) return <main><p>Loading…</p></main>;
  return <PlayersRoute pathname={pathname} />;
}
