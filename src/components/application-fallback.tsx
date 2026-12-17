"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ExternalLink, Search, X } from "lucide-react";

type Posting = { id: string; url: string; title: string };
export function ApplicationFallback({ postings }: { postings: Posting[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const unseen = postings.some(p => {
      try { return !localStorage.getItem("application-fallback:" + p.id); } catch { return true; }
    });
    if (!unseen) return;
    function show() {
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      observer.disconnect();
      el.showModal();
    }
    const observer = new MutationObserver(show);
    observer.observe(document.body, { subtree:true, childList:true, attributes:true, attributeFilter:["open"] });
    show();
    return () => observer.disconnect();
  }, [postings]);
  function dismiss() {
    for (const p of postings) {
      try { localStorage.setItem("application-fallback:" + p.id, "1"); } catch {}
    }
    dialog.current?.close();
  }
  return <dialog ref={dialog} onCancel={dismiss} aria-labelledby="fallback-heading"
    className="m-auto max-h-[90dvh] w-[min(480px,92vw)] overflow-auto rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl backdrop:bg-black/40">
    <div className="flex items-start justify-between gap-3">
      <h2 id="fallback-heading" className="text-xl font-semibold">Auto apply couldn’t finish</h2>
      <button type="button" aria-label="Close" onClick={dismiss}><X size={18} /></button>
    </div>
    <p className="my-4 text-sm leading-6 text-muted">After two unsuccessful attempts, we’ve paused Auto apply for {postings.length === 1 ? "this job" : "these jobs"}. You can apply on the employer’s site or explore other roles.</p>
    {postings.map(p => <div key={p.id} className="mb-4">
      <p className="mb-2 break-words text-sm font-medium">{p.title}</p>
      <a href={p.url} target="_blank" rel="noreferrer" className="btn-primary w-full" onClick={dismiss}><ExternalLink size={15} />Apply manually</a>
    </div>)}
    <Link href="/discover" onClick={dismiss} className="btn-ghost w-full"><Search size={15} />Browse other jobs</Link>
  </dialog>;
}
