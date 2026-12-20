"use client";

import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { NavLink } from "./nav-link";

export function RunnerNavLink() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/runner/status", { cache: "no-store" });
        if (!response.ok) return;
        const data: { online: boolean } = await response.json();
        if (active) setOnline(data.online);
      } catch {
        // Keep the last known status if the network is unavailable.
      }
    };
    void check();
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, []);
  return <NavLink href="/runner" icon={<Bot size={16} />} status={online === false ? "Connect runner to automate your job filling" : undefined}>Runner</NavLink>;
}
