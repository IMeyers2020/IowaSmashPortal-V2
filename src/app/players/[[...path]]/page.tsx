import { PlayersClient } from "./PlayersClient";

export function generateStaticParams() {
  return [{ path: [] }];
}

export default function Page() {
  return <PlayersClient />;
}
