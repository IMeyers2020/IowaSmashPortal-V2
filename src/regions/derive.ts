import type { RegionResolver } from "../stats/players";

export interface RegionConfig {
  slug: string;
  name: string;
  cities: string[];
}

const norm = (s: string) => s.trim().toLowerCase();

/** A tournament's Region slug from its venue city, or null for online, non-Iowa or unmappable events. */
export function deriveRegion(
  t: { city: string | null; addrState: string | null; isOnline: boolean },
  regions: RegionConfig[],
): string | null {
  if (t.isOnline || t.addrState !== "IA" || !t.city) return null;
  const city = norm(t.city);
  return regions.find((r) => r.cities.some((c) => norm(c) === city))?.slug ?? null;
}

/** A RegionResolver backed by the hand-curated Region config. */
export function configRegionResolver(regions: RegionConfig[]): RegionResolver {
  return {
    forLocation: (loc) => deriveRegion({ city: loc.city, addrState: loc.state?.trim().toUpperCase() === "IA" || loc.state?.trim().toLowerCase() === "iowa" ? "IA" : loc.state, isOnline: false }, regions),
    forTournament: (t) => deriveRegion(t, regions),
  };
}
