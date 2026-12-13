"use client";

import { useEffect, useState } from "react";

const SNAPSHOTS = "/snapshots/";

async function load<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(SNAPSHOTS + path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export type SnapshotState<T> = { status: "loading" } | { status: "missing" } | { status: "ready"; data: T };

export function useSnapshot<T>(path: string | null): SnapshotState<T> {
  const [state, setState] = useState<SnapshotState<T>>({ status: "loading" });
  useEffect(() => {
    if (path === null) return setState({ status: "missing" });
    let cancelled = false;
    setState({ status: "loading" });
    load<T>(path).then((data) => !cancelled && setState(data ? { status: "ready", data } : { status: "missing" }));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state;
}

export const tournamentHref = (t: { id: number; slug: string }) => `/tournaments/${t.id}/${t.slug}`;

export const dateFmt = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "medium" });

type RegionList = { regions: { slug: string; name: string }[] };

/** Maps a Region slug to its display name; falls back to the slug until (or unless) the Region list loads. */
export function useRegionName(): (slug: string) => string {
  const regions = useSnapshot<RegionList>("regions/index.json");
  const names = new Map(regions.status === "ready" ? regions.data.regions.map((r) => [r.slug, r.name]) : []);
  return (slug) => names.get(slug) ?? slug;
}
