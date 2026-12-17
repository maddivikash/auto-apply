"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Monitor, Plug, X } from "lucide-react";
import { dismissRunnerPrompt } from "@/app/actions";

export function RunnerPrompt({ uid, prompt, connected, next, preparing }: {
  uid: string; prompt: boolean; connected: boolean; next: number | null; preparing: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closed, setClosed] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const key = "runner-prompt:" + uid;
  useEffect(() => {
    const schedule = () => router.refresh();
    const timer = next !== null ? setTimeout(schedule, next + 300) : undefined;
    const watch = preparing && path === "/discover" ? setInterval(() => {
      if (document.visibilityState === "visible") schedule();
    }, 10000) : undefined;
    window.addEventListener("lazyapply:queued", schedule);
    return () => {
      clearTimeout(timer);
      clearInterval(watch);
      window.removeEventListener("lazyapply:queued", schedule);
    };
  }, [next, preparing, path, router]);
  useEffect(() => {
    if (!prompt || closed || !["/dashboard", "/discover"].includes(path) && !path.startsWith("/a/")) return;
    try { if (localStorage.getItem(key)) return; } catch {}
    const el = ref.current;
    if (!el) return;
    const show = () => {
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      observer.disconnect();
      el.showModal();
    };
    const observer = new MutationObserver(show);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    show();
    return () => { observer.disconnect(); el.close(); };
  }, [prompt, closed, key, path]);

  function dismiss(destination?: string) {
    setClosed(true);
    ref.current?.close();
    try { localStorage.setItem(key, "1"); } catch {}
    void dismissRunnerPrompt().catch(() => {}).finally(() => {
      if (destination) router.push(destination);
    });
  }

  return (
    <dialog ref={ref} aria-labelledby="runner-heading" onCancel={() => dismiss()}
      className="m-auto w-[min(460px,93vw)] rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl backdrop:bg-black/40">
      <div className="flex items-start justify-between gap-3">
        <h2 id="runner-heading" className="text-xl font-semibold">Your application is waiting</h2>
        <button type="button" onClick={() => dismiss()} aria-label="Close"><X size={20} /></button>
      </div>
      <p className="my-4 text-sm leading-6 text-muted">{connected ? "Check that your runner is open on your computer." : "Set up the runner once per computer to fill applications in Chrome."} If you use an AI agent with a browser, you can connect it through MCP instead.</p>
      <div className="grid gap-3">
        <button className="btn-primary" onClick={() => dismiss("/runner")}><Monitor size={16} />{connected ? "Check runner" : "Set up runner"}</button>
        <button className="btn-ghost" onClick={() => dismiss("/connect")}><Plug size={16} />Connect an agent via MCP</button>
        <button className="btn-quiet" onClick={() => dismiss()}>Don’t show again</button>
      </div>
    </dialog>
  );
}
