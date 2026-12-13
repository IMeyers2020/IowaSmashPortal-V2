import type { RegionConfig } from "./derive";

/**
 * Hand-curated Regions (a Region is a named set of cities). PROPOSED list: confirm or edit with the owner.
 * A city may appear in at most one Region; tournaments in unlisted cities get no Region.
 */
export const REGIONS: RegionConfig[] = [
  {
    slug: "des-moines-metro",
    name: "Des Moines Metro",
    cities: ["Des Moines", "West Des Moines", "Ankeny", "Urbandale", "Johnston", "Clive", "Altoona", "Waukee", "Windsor Heights", "Norwalk", "Pleasant Hill", "Grimes", "Indianola"],
  },
  { slug: "ames", name: "Ames", cities: ["Ames", "Nevada", "Boone", "Huxley"] },
  { slug: "iowa-city-cedar-rapids", name: "Iowa City / Cedar Rapids", cities: ["Iowa City", "Coralville", "North Liberty", "Cedar Rapids", "Marion", "Hiawatha"] },
  { slug: "cedar-valley", name: "Cedar Valley", cities: ["Cedar Falls", "Waterloo", "Evansdale"] },
  { slug: "quad-cities", name: "Quad Cities", cities: ["Davenport", "Bettendorf", "Le Claire"] },
  { slug: "siouxland", name: "Siouxland", cities: ["Sioux City", "South Sioux City"] },
  { slug: "dubuque", name: "Dubuque", cities: ["Dubuque"] },
  { slug: "council-bluffs", name: "Council Bluffs", cities: ["Council Bluffs"] },
];
