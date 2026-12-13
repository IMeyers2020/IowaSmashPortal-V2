"use client";

import { useState } from "react";

const ADMIN_API_URL = process.env.NEXT_PUBLIC_ADMIN_API_URL ?? "";

/** Admin-only repair button: runs the same checkpointed sync as the nightly schedule. */
export function SyncNow({ token, apiUrl = ADMIN_API_URL }: { token: string; apiUrl?: string }) {
  const [status, setStatus] = useState<"idle" | "busy" | "started" | "failed">("idle");
  const run = async () => {
    setStatus("busy");
    try {
      const res = await fetch(`${apiUrl}/sync`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
      setStatus(res.ok ? "started" : "failed");
    } catch {
      setStatus("failed");
    }
  };
  return (
    <div>
      <button onClick={run} disabled={status === "busy"}>Sync now</button>
      {status === "started" && <p role="status">Sync started. It resumes from the last checkpoint; data appears when it finishes.</p>}
      {status === "failed" && <p role="alert">Sync failed to start.</p>}
    </div>
  );
}
