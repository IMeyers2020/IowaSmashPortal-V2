"use client";

import { useEffect, useState } from "react";

export const MANIFEST_URL = "/snapshots/manifest.json";

type Manifest = { schemaVersion: number; dataUpdatedAt: string };

function formatUpdated(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Site-wide footer (rendered by the root layout) showing when the Snapshots were last built. */
export function DataUpdated() {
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
    <footer>
      {updated === undefined
        ? "Loading data time…"
        : updated === null
          ? "Data update time unavailable"
          : `Data updated ${formatUpdated(updated)}`}
    </footer>
  );
}
