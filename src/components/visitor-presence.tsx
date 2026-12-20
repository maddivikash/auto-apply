"use client";
import { useEffect } from "react";

export function VisitorPresence() {
  useEffect(() => {
    let id: string;
    try {
      id = localStorage.getItem("lazy-apply-visitor") || crypto.randomUUID();
      localStorage.setItem("lazy-apply-visitor", id);
    } catch { return; }
    const ping = () => {
      if (document.visibilityState === "visible") {
        void fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
      }
    };
    ping();
    const timer = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ping); };
  }, []);
  return null;
}
