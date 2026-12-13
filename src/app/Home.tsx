"use client";

import { useEffect, useState } from "react";
import { AuthNav } from "./AuthNav";
import { RegionsNav } from "../regions/RegionsRoute";

export const MANIFEST_URL = "/snapshots/manifest.json";

type Manifest = { schemaVersion: number; dataUpdatedAt: string };

function formatUpdated(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function Home() {
  const [updated, setUpdated] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    fetch(MANIFEST_URL)
      .then((res) => (res.ok ? (res.json() as Promise<Manifest>) : Promise.reject(res.status)))
      .then((m) => !cancelled && setUpdated(m.dataUpdatedAt))
      .catch(() => !cancelled && setUpdated(null));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <header>
        <AuthNav />
        <RegionsNav />
      </header>
      <main>
        <h1>Iowa Smash Portal</h1>
        <p>Tournaments, regions, rankings and weekly stats for Iowa Smash Ultimate.</p>
      </main>
      <footer>
        {updated === undefined
          ? "Loading data time…"
          : updated === null
            ? "Data update time unavailable"
            : `Data updated ${formatUpdated(updated)}`}
      </footer>
    </>
  );
}
