"use client";

import { useEffect, useState } from "react";
import { RegionsRoute } from "../../../regions/RegionsRoute";

export function RegionsClient() {
  const [pathname, setPathname] = useState<string | null>(null);
  useEffect(() => setPathname(window.location.pathname.replace(/\/+$/, "") || "/"), []);
  if (pathname === null) return <main><p>Loading…</p></main>;
  return <RegionsRoute pathname={pathname} />;
}
