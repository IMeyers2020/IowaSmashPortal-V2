"use client";

import { useEffect, useState } from "react";
import { completeSignIn } from "../../../lib/auth";

export default function Callback() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    if (!code) return setFailed(true);
    completeSignIn(code).then((ok) => (ok ? window.location.replace("/") : setFailed(true)));
  }, []);
  return <main>{failed ? "Sign-in failed. Please try again." : "Signing in…"}</main>;
}
