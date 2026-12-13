import type { ReactNode } from "react";
import { PlayerSearch } from "../players/PlayerSearch";
import { DataUpdated } from "./DataUpdated";
import { SiteNav } from "./SiteNav";
import "./globals.css";

export const metadata = { title: "Iowa Smash Portal" };
export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <SiteNav />
          <PlayerSearch />
        </header>
        {children}
        <DataUpdated />
      </body>
    </html>
  );
}
