"use client";
import { createContext, useContext, useState } from "react";

const Mode = createContext<{auto:boolean; change:(value:boolean)=>void} | null>(null);
export const useSubmissionMode = () => useContext(Mode)!;

export function SubmissionMode({ initial, children }: { initial: boolean; children: React.ReactNode }) {
  const [auto, setAuto] = useState(initial);
  function change(value: boolean) {
    setAuto(value);
    document.cookie = "submissionMode=" + (value ? "auto" : "review") + "; Path=/; SameSite=Lax; Max-Age=31536000";
  }
  return <Mode.Provider value={{ auto, change }}>{children}</Mode.Provider>;
}

export function SubmissionSwitch() {
  const { auto, change } = useSubmissionMode();
  return (
    <button type="button" role="switch" aria-checked={auto} onClick={() => change(!auto)}
      className="inline-flex min-h-9 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium text-fg hover:bg-accent-soft">
      <span aria-hidden className={"flex h-5 w-9 items-center rounded-full p-0.5 transition-colors " + (auto ? "bg-accent" : "bg-muted")}>
        <span className={"size-4 rounded-full bg-white shadow-sm motion-safe:transition-transform " + (auto ? "translate-x-4" : "")} />
      </span>
      Submit automatically
    </button>
  );
}
