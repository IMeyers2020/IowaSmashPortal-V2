import type { ReactNode } from "react";
import { PlayerSearch } from "../players/PlayerSearch";

export const metadata = { title: "Iowa Smash Portal" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <PlayerSearch />
        </header>
        {children}
      </body>
    </html>
  );
}
