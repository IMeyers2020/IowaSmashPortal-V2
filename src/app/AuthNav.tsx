"use client";

import { useEffect, useState } from "react";
import { authorizeUrl, getSession, isAdmin, startSignIn, type Session } from "../lib/auth";

export function AuthNav() {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => setSession(getSession()), []);

  if (!session) {
    return (
      <a
        href={authorizeUrl()}
        onClick={(e) => {
          e.preventDefault();
          void startSignIn();
        }}
      >
        Sign in with Google
      </a>
    );
  }
  return isAdmin(session) ? <a href="/admin.html">Admin</a> : null;
}
