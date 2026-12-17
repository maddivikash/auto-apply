"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { FREE_APPLICATIONS, type Plan } from "@/lib/plans";

/**
 * Shown once, right after the user's free applications are submitted. Closing it records that it was
 * seen so it does not return.
 */
export function PlanOffer({ plans, dismiss }: { plans: Plan[]; dismiss: () => Promise<void> }) {
  const [open, setOpen] = useState(true);
  const [, start] = useTransition();
  if (!open) return null;
  const close = () => { setOpen(false); start(() => dismiss()); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#121826]/50 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="plan-offer-title" onClick={close}>
      <div className="panel max-h-[90dvh] overflow-y-auto w-full max-w-[640px] p-7" onClick={(e) => e.stopPropagation()}>
        <span className="pill bg-go-soft text-go">{FREE_APPLICATIONS} of {FREE_APPLICATIONS} free applications submitted</span>
        <h2 id="plan-offer-title" className="mt-4 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Get 100 more applications</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">Each application includes a tailored resume. Pay once and use your applications at your own pace. No expiration or subscription.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {plans.map((p) => (
            <div key={p.region} className="rounded-[var(--radius-ctl)] border border-line p-5">
              <span className="text-[12.5px] text-muted">{p.region}</span>
              <div className="mt-1 flex items-baseline gap-2.5"><span className="display text-[34px]">{p.price}</span><s className="text-[14px] text-faint">{p.regular}</s></div>
              <span className="text-[12.5px] text-muted">100 applications · One-time payment</span>
              <a href={p.href || "/sprint#request"} className="btn-primary mt-5 w-full">Continue applying</a>
              <p className="mt-2 text-center text-[11px] text-muted">{p.unit} per application</p>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div><p className="text-sm">You can browse all jobs for free.</p>
            <Link href="/discover" onClick={close} className="text-sm font-semibold text-accent underline">Browse jobs and apply manually</Link>
          </div>
          <button type="button" onClick={close} className="btn-quiet">Maybe later</button></div>
      </div>
    </div>
  );
}
