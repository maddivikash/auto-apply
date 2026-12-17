"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { FileUp, X } from "lucide-react";
import { ResumeImport } from "@/components/resume-import";
import { SubmitButton } from "./submit-button";

export function ResumeWelcome({ uid }: { uid: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const path = usePathname();
  const welcome = useSearchParams().get("welcome") === "1";
  const key = "resume-welcome:" + uid;
  useEffect(() => {
    const el = dialog.current;
    if (!el || !(path === "/dashboard" || (path === "/profile" && welcome))) return;
    try { if (sessionStorage.getItem(key)) return; } catch {}
    el.showModal();
    return () => el.close();
  }, [path, welcome, key]);

  function dismiss() {
    try { sessionStorage.setItem(key, "later"); } catch {}
    dialog.current?.close();
    if (saved) window.location.reload();
  }

  return (
    <dialog ref={dialog} aria-labelledby="resume-title" onCancel={e => busy ? e.preventDefault() : dismiss()}
      className="m-auto w-[min(440px,92vw)] rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl backdrop:bg-black/40">
      <div className="flex items-start justify-between">
        <FileUp className="text-go" size={28} />
        <button type="button" disabled={busy} onClick={dismiss} aria-label="Close"><X size={20} /></button>
      </div>
      <h2 id="resume-title" className="mt-5 text-2xl font-semibold tracking-tight">{saved ? "Select your country to see relevant job matches" : "Find jobs that fit your resume"}</h2>
      {!saved && <p className="mt-2 text-sm leading-6 text-muted">Upload your resume, choose a country and see your best job matches. You can edit your profile before applying.</p>}
      <ResumeImport onBusy={setBusy} onSaved={() => setSaved(true)} className="mt-5 grid gap-3">
        <input type="file" name="resume" required aria-label="Upload resume" accept=".pdf,.txt,.md"
          className="min-w-0 w-full rounded-lg border border-dashed border-line-strong p-4 text-sm file:mr-3 file:font-medium"
          />
        <p className="text-xs text-muted">PDF or plain text · Up to 5 MB</p>
        <SubmitButton pending="Uploading">Save profile and continue</SubmitButton>
        <button type="button" className="btn-quiet" onClick={dismiss}>Maybe later</button>
      </ResumeImport>
    </dialog>
  );
}
