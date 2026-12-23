"use client";

import { useRef } from "react";
import { Play, X } from "lucide-react";

/** A replayable walkthrough, available without leaving the current page. */
export function WalkthroughVideo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  function open() {
    dialog.current?.showModal();
    if (video.current) {
      video.current.currentTime = 0;
      void video.current.play().catch(() => {});
    }
  }
  function stop() { video.current?.pause(); }

  return <>
    <button type="button" onClick={open} aria-label="Watch the Lazy Apply walkthrough" className="fixed bottom-5 right-5 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-[#0b716a] px-4 text-[13px] font-semibold text-white shadow-[0_8px_26px_rgba(11,70,65,0.3)] transition hover:bg-[#095d57] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:bottom-6 sm:right-6">
      <Play size={15} fill="currentColor" /> <span>Watch demo</span>
    </button>
    <dialog ref={dialog} onClose={stop} aria-labelledby="walkthrough-title" className="m-auto max-h-[90dvh] w-[min(92vw,900px)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-fg shadow-2xl backdrop:bg-[#081b1acc]">
      <div className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6">
        <div><h2 id="walkthrough-title" className="text-base font-semibold">See how Lazy Apply works</h2><p className="mt-1 text-[12.5px] text-muted">A real job posting with a fictional test profile. No application was submitted.</p></div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close walkthrough" className="btn-quiet h-9 w-9 !px-0"><X size={18} /></button>
      </div>
      <video ref={video} className="aspect-[8/5] w-full bg-[#102b28]" controls playsInline preload="metadata" aria-label="Lazy Apply application walkthrough">
        <source src="/how/lazy-apply-walkthrough.mp4" type="video/mp4" />
        <track src="/how/lazy-apply-walkthrough.vtt" kind="captions" srcLang="en" label="English" default />
        Your browser cannot play this video.
      </video>
      <div className="px-5 py-4 text-[12.5px] leading-5 text-muted sm:px-6">Follow along: add your résumé and answers, connect the runner, then choose Review first for a job. Runner setup and the sample form are illustrated; the recorded application uses fictional details.</div>
    </dialog>
  </>;
}
