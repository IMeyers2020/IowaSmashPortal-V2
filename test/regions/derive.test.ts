import { deriveRegion, type RegionConfig } from "../../src/regions/derive";
import { REGIONS } from "../../src/regions/config";

const cfg: RegionConfig[] = [
  { slug: "metro", name: "Metro", cities: ["Des Moines", "Ankeny"] },
  { slug: "ames", name: "Ames", cities: ["Ames"] },
];
const t = (over: object) => ({ city: "Ames", addrState: "IA", isOnline: false, ...over });

describe("deriveRegion", () => {
  it("maps a venue city to its Region, ignoring case and spacing", () => {
    expect(deriveRegion(t({ city: "  ankeny " }), cfg)).toBe("metro");
    expect(deriveRegion(t({}), cfg)).toBe("ames");
  });
  it("gives no Region to online events", () => {
    expect(deriveRegion(t({ isOnline: true }), cfg)).toBeNull();
  });
  it("gives no Region to unmappable events (unknown or missing city, non-Iowa)", () => {
    expect(deriveRegion(t({ city: "Atlantis" }), cfg)).toBeNull();
    expect(deriveRegion(t({ city: null }), cfg)).toBeNull();
    expect(deriveRegion(t({ addrState: "NE", city: "Ames" }), cfg)).toBeNull();
  });
});

describe("committed Region config", () => {
  it("has unique slugs and no city in two Regions", () => {
    expect(new Set(REGIONS.map((r) => r.slug)).size).toBe(REGIONS.length);
    const cities = REGIONS.flatMap((r) => r.cities.map((c) => c.toLowerCase()));
    expect(new Set(cities).size).toBe(cities.length);
  });
});
