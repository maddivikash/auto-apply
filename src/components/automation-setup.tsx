"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { Check, Monitor, Plug, X } from "lucide-react";
import { checkRunnerAction } from "@/app/actions";
import { CopyField } from "./copy-field";
import Link from "next/link";

export function AutomationSetup({ count, track, back }: {
  count: number; track: () => void; back?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const connected = useEffectEvent(track);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let active = true;
    let checking = false;
    async function check() {
      if (checking || document.hidden) return;
      checking = true;
      const online = await checkRunnerAction().catch(() => false);
      checking = false;
      if (online && active) connected();
    }
    const timer = setInterval(check, 10000);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", check);
      el.close();
    };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="setup-title" onCancel={e => { e.preventDefault(); track(); }}
      className="m-auto max-h-[92dvh] w-[min(540px,94vw)] overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl backdrop:bg-black/40 sm:p-7">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-medium text-go"><Check size={16} />
          {count} {count === 1 ? "application" : "applications"} queued
        </span>
        <button type="button" className="btn-quiet" aria-label="Close and track applications" onClick={track}><X size={18} /></button>
      </div>
      <h2 id="setup-title" className="mt-2 text-2xl font-semibold tracking-tight">Connect to finish applying</h2>
      <p className="mt-2 text-sm leading-5 text-muted">We’re preparing your applications. Connect a runner to fill and submit them automatically. We’ll pause if we need answers.</p>
      <section className="my-5 rounded-xl border border-accent/30 bg-accent-soft p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Monitor size={16} /> Run on your computer</h3>
        <p className="my-3 text-sm leading-5">With Chrome and Node.js 18+ installed, run this in Terminal or PowerShell.</p>
        <CopyField label="Runner command" value="npx https://lazyapply.online/lazy-apply-0.1.11.tgz" />
        <p className="mt-3 text-sm leading-5">Confirm the matching code in your browser and choose automatic startup. Keep your computer awake.</p>
        <Link href="/runner" className="mt-3 inline-block text-sm font-medium text-accent underline">Runner setup and status</Link>
      </section>
      <Link href="/connect" className="btn-ghost w-full"><Plug size={16} /> Connect an AI agent via MCP</Link>
      <p className="mt-2 text-xs leading-5 text-muted">Use an agent with browser access and ask it to finish your queued applications.</p>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        {back && <button type="button" className="btn-quiet" onClick={back}>Back to matches</button>}
        <button type="button" className="btn-primary" onClick={track}>Track applications</button>
      </div>
    </dialog>
  );
}
