"use client";

import { useEffect, useState } from "react";

export function AuthCardSkeleton({ title, failed = false }: { title: string; failed?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (failed) return;
    // Keep the original authentication request alive even on a slow network.
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [failed]);

  return (
    <div className="w-full max-w-[400px] rounded-[16px] bg-surface px-8 py-10 text-center shadow-[var(--ring)]">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      <div role="status" aria-live="polite" className="mt-4 text-sm leading-6 text-muted">
        {failed ? "We couldn’t connect to the sign-in service." : slow ?
          "This is taking longer than usual. You can keep waiting or retry." :
          <span className="inline-flex items-center gap-2"><span aria-hidden className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent motion-reduce:animate-none" />Connecting securely…</span>}
      </div>
      {(slow || failed) && <>
        <button type="button" className="btn-primary mt-5" onClick={() => window.location.reload()}>Retry connection</button>
        <p className="mt-4 text-xs leading-5 text-muted">If this keeps happening, check whether your browser or network blocks clerk.lazyapply.online.</p>
      </>}
      <noscript>Enable JavaScript to continue.</noscript>
    </div>
  );
}
