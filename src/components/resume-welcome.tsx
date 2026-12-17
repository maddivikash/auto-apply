"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { FileUp, X } from "lucide-react";
import { importResumeAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export function ResumeWelcome({ uid }: { uid: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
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
  }

  return (
    <dialog ref={dialog} aria-labelledby="resume-title" onCancel={dismiss}
      className="m-auto w-[min(440px,92vw)] rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl backdrop:bg-black/40">
      <div className="flex items-start justify-between">
        <FileUp className="text-go" size={28} />
        <button type="button" onClick={dismiss} aria-label="Close"><X size={20} /></button>
      </div>
      <h2 id="resume-title" className="mt-5 text-2xl font-semibold tracking-tight">Find jobs that fit your resume</h2>
      <p className="mt-2 text-sm leading-6 text-muted">We’ll save your contact details, work history, education and skills to your profile and show your best job matches. You can edit everything before applying.</p>
      <form action={importResumeAction} className="mt-5 grid gap-3">
        <input type="file" name="resume" required aria-label="Upload resume" accept=".pdf,.txt,.md"
          className="min-w-0 w-full rounded-lg border border-dashed border-line-strong p-4 text-sm file:mr-3 file:font-medium"
          onChange={(event) => setError((event.target.files?.[0]?.size ?? 0) > 5 * 1024 * 1024 ? "Choose a file under 5 MB." : "")} />
        <p className="text-xs text-muted">PDF or plain text · Up to 5 MB</p>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> :
          <SubmitButton pending="Reading your resume…">Save profile and show jobs</SubmitButton>}
        <button type="button" className="btn-quiet" onClick={dismiss}>Maybe later</button>
      </form>
    </dialog>
  );
}
