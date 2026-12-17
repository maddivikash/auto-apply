"use client";
import { SubmissionSwitch, useSubmissionMode } from "./submission-mode";
import { createApplicationAction } from "@/app/actions";
import { LinkInput } from "./link-input";
import { SubmitButton } from "./submit-button";

export function ApplicationForm({ url }: { url?: string }) {
  const { auto } = useSubmissionMode();
  return <form action={async data => {
    const result = await createApplicationAction(data);
    window.dispatchEvent(new Event(result === "trial" ? "lazyapply:trial" : "lazyapply:limit"));
  }} className={url ? "flex flex-col items-center gap-1" : "panel lift flex flex-col gap-2 p-2 lg:flex-row md:items-center"}>
    {url ? <input type="hidden" name="url" value={url} /> : <LinkInput large />}
    {!url && <SubmissionSwitch />}
    <input type="hidden" name="autoSubmit" value={auto ? "yes" : "no"} />
    <SubmitButton pending="Starting" className={url ? "btn-primary h-8 min-w-26 text-xs" : "btn-primary h-12 px-5"}>{auto ? "Auto apply" : "Review first"}</SubmitButton>
  </form>;
}
