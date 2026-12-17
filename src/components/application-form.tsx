"use client";
import { useState } from "react";
import { createApplicationAction } from "@/app/actions";
import { LinkInput } from "./link-input";
import { SubmitButton } from "./submit-button";

export function ApplicationForm({ url }: { url?: string }) {
  const [auto, setAuto] = useState(true);
  return <form action={createApplicationAction} className={url ? "flex flex-col items-center gap-1" : "panel lift flex flex-col gap-2 p-2 md:flex-row md:items-center"}>
    {url ? <input type="hidden" name="url" value={url} /> : <LinkInput large />}
    <label className="flex items-center gap-1 px-2 text-xs">
      <input type="checkbox" name="autoSubmit" value="yes" checked={auto} onChange={e => setAuto(e.target.checked)} />
      Submit automatically
    </label>
    <SubmitButton pending="Starting" className={url ? "btn-primary h-8 text-xs" : "btn-primary h-12 px-5"}>{auto ? "Auto apply" : "Review first"}</SubmitButton>
  </form>;
}
