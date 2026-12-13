import { RegionsClient } from "./RegionsClient";

/** Region pages are client-routed from the Regions snapshot, so only the shell is pre-rendered. */
export function generateStaticParams() {
  return [{ path: [] }];
}

export default function Page() {
  return <RegionsClient />;
}
