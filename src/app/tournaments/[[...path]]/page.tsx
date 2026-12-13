import { TournamentsClient } from "./TournamentsClient";

export function generateStaticParams() {
  return [{ path: [] }];
}

export default function Page() {
  return <TournamentsClient />;
}
