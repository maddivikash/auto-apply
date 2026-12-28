"use client";

import { useEffect, useRef, useState } from "react";
import { AutomationSetup } from "./automation-setup";
import { SubmissionSwitch, useSubmissionMode } from "./submission-mode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";

type Match = { title: string; company: string; location: string; url: string; percent: number; gaps: string[]; hits: string[] };
export function TopMatches({ jobs, enqueue }: {
  jobs: Match[];
  enqueue: (urls: string[], auto: boolean) => Promise<{ selected: string[]; setup: boolean; count: number } | null>;
}) {
  const { auto } = useSubmissionMode();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [queued, setQueued] = useState<string[]>([]);
  const [setup, setSetup] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remaining = jobs.filter(job => !queued.includes(job.url));
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [setup]);

  function close() {
    dialog.current?.close();
    router.replace("/discover", { scroll: false });
    if (queued.length) window.dispatchEvent(new Event("lazyapply:queued"));
  }
  async function apply(selected: Match[]) {
    if (busy || !selected.length) return;
    setBusy(true);
    setError("");
    try {
      const accepted = await enqueue(selected.map(job => job.url), auto);
      if (!accepted) {
        close();
        window.dispatchEvent(new Event("lazyapply:limit"));
        return;
      }
      const all = [...new Set([...queued, ...accepted.selected])];
      setQueued(all);
      if (accepted.setup) setSetup(accepted.count);
      else if (all.length === jobs.length) router.replace("/dashboard");
    } catch {
      setError("Could not confirm the queue. Check Applications before trying again.");
    } finally {
      setBusy(false);
    }
  }

  if (setup) return <AutomationSetup count={setup} track={() => router.replace("/dashboard")}
    back={remaining.length ? () => setSetup(0) : undefined} />;

  return (
    <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) close(); }}
      aria-labelledby="matches-title" className="m-auto max-h-[92dvh] w-[min(620px,94vw)] overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl backdrop:bg-black/40 sm:p-7">
      <div className="flex items-center gap-1.5 text-sm font-medium text-go"><Check size={16} /> Profile saved</div>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight" id="matches-title">Your top job matches</h2>
      <p className="mt-2 text-sm leading-5 text-muted">These estimates compare your resume with the full job descriptions. Auto apply authorizes your runner to tailor, fill and submit each selected application. Missing answers pause it for review.</p>
      <SubmissionSwitch />
      <ul className="my-4 divide-y divide-line border-y border-line">
        {jobs.map(job => (
          <li key={job.url} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0 flex-1 basis-48">
              <span className="text-xs font-semibold tabular-nums text-go">{job.percent}% match</span>
              <span className="ml-2 text-xs text-muted">{job.hits?.join(" · ")}</span>
              {job.gaps.length > 0 && <p className="mt-1 text-xs text-muted">Check requirements · {job.gaps.join(" · ")}</p>}
              <a className="mt-1 block break-words font-semibold hover:underline" href={job.url} target="_blank" rel="noreferrer">{job.title} <ExternalLink size={13} className="inline" /></a>
              <p className="mt-1 text-sm text-muted">{[job.company, job.location].filter(Boolean).join(" · ")}</p>
            </div>
            <a href={job.url} target="_blank" rel="noreferrer" className="btn-quiet text-xs">Apply manually</a>
            <button type="button" className="btn-ghost h-9" disabled={busy || queued.includes(job.url)} onClick={() => apply([job])}>
              {queued.includes(job.url) ? "Queued ✓" : auto ? "Auto apply" : "Review first"}
            </button>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="text-sm">
        {error && <p className="mb-3 text-danger">{error}</p>}
        {queued.length > 0 && <p className="mb-3">{queued.length} queued. <Link className="underline" href="/dashboard">Track applications</Link></p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={busy || !remaining.length} onClick={() => apply(remaining)}>
          {busy ? "Queuing…" : remaining.length ? `${auto ? "Apply all" : "Review all"} (${remaining.length})` : "All queued"}
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Close</button>
      </div>
    </dialog>
  );
}
