"use client";

import { useSearchParams } from "next/navigation";
import { Search, Sparkles } from "lucide-react";

export default function Loading() {
  const params = useSearchParams();
  return <SearchProgress matching={params.get("from") === "resume"}/>;
}

export function SearchProgress({matching}: {matching:boolean}) {
  return <div className="mx-auto grid w-full max-w-lg gap-5 py-6 text-center" role="status" aria-live="polite">
    <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent">
      <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent motion-safe:animate-spin" />
      <Search size={23}/><Sparkles size={14} className="absolute right-0 top-0 bg-surface" />
    </div>
    <div>
      <p className="text-lg font-semibold tracking-tight">{matching ? "Finding your best matches" : "Finding open roles"}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">{matching ? "We’ll shortlist up to 10 roles, compare their job descriptions with your resume and show your top 3." : "Checking the latest listings against your filters."}</p>
    </div>
    <div aria-hidden className="space-y-2 text-left">
      {[82,66,74].map(width => <div key={width} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 motion-safe:animate-pulse">
        <span className="h-9 w-9 rounded-lg bg-accent-soft"/>
        <div className="flex-1 space-y-2"><div className="h-2.5 rounded-full bg-surface-2" style={{width:width+"%"}}/><div className="h-2 w-1/2 rounded-full bg-surface-2"/></div>
      </div>)}
    </div>
  </div>;
}
