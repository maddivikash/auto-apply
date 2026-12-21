"use client";
import { useState } from "react";
export function ReferralLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="panel p-5"><p className="font-semibold">Invite a friend, earn 10 free applications</p><p className="mt-1 text-sm text-muted">Share your link. You get 10 extra application credits when a new user signs up and verifies their email.</p><div className="mt-3 flex flex-wrap gap-2"><input className="field min-w-0 flex-1" aria-label="Your invite link" readOnly value={url} /><button type="button" className="btn-ghost" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy link"}</button></div></div>;
}
