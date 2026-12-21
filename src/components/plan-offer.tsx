"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Plan } from "@/lib/plans";

export function PausedUpgrade() {
  return <button type="button" className="btn-primary h-8 text-xs"
    onClick={() => window.dispatchEvent(new Event("lazyapply:upgrade"))}>Get Pro</button>;
}

export function PlanBadge({ pro }: { pro: boolean }) {
  return <button type="button" className="rounded-full bg-accent-soft px-2 py-1 text-xs font-semibold text-accent"
    onClick={() => window.dispatchEvent(new Event("lazyapply:upgrade"))}>{pro ? "Pro" : "Get Pro"}</button>;
}

export function PlanOffer({ plans }: { plans: Plan[] }) {
  const [open, setOpen] = useState<"trial" | "limit" | "upgrade" | null>(null);
  useEffect(() => {
    const trial = () => setOpen("trial");
    const limit = () => setOpen("limit");
    const upgrade = () => setOpen("upgrade");
    window.addEventListener("lazyapply:trial", trial);
    window.addEventListener("lazyapply:limit", limit);
    window.addEventListener("lazyapply:upgrade", upgrade);
    return () => {
      window.removeEventListener("lazyapply:trial", trial);
      window.removeEventListener("lazyapply:limit", limit);
      window.removeEventListener("lazyapply:upgrade", upgrade);
    };
  }, []);
  if (!open) return null;
  const close = () => setOpen(null);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#121826]/50 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="plan-offer-title" onClick={close}>
      <div className="panel max-h-[90dvh] overflow-y-auto w-full max-w-[640px] p-7" onClick={(e) => e.stopPropagation()}>
        <span className="pill bg-go-soft text-go">{open === "trial" ? "You’ve submitted all 3 free applications" : open === "limit" ? "You’ve used all your application credits." : "Lazy Apply Pro"}</span>
        <h2 id="plan-offer-title" className="mt-4 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Get Pro for 100 more applications</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">Each application includes a tailored resume. Pay once and use your applications at your own pace. No expiration or subscription.</p>
        <div className="mt-6 grid gap-4">
          {plans.map((p) => (
            <div key={p.region} className="rounded-[var(--radius-ctl)] border border-line p-5">
              <span className="text-[12.5px] text-muted">{p.sale || p.region}</span>
              <div className="mt-1 flex items-baseline gap-2.5"><span className="display text-[34px]">{p.price}</span>{p.regular && <s className="text-[14px] text-faint">{p.regular}</s>}</div>
              <span className="text-[12.5px] text-muted">100 applications · One-time payment</span>
              {p.href ? <a href={p.href} className="btn-primary mt-5 w-full">Get 100 applications</a>
                : <a className="btn-primary mt-5 w-full" href={"mailto:hello@lazyapply.online?subject=" + encodeURIComponent("Lazy Apply Pro request " + p.price)}>Request Pro by email</a>}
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
