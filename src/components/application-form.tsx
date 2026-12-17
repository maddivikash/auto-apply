"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AutomationSetup } from "./automation-setup";
import { SubmissionSwitch, useSubmissionMode } from "./submission-mode";
import { createApplicationAction } from "@/app/actions";
import { LinkInput } from "./link-input";
import { SubmitButton } from "./submit-button";

export function ApplicationForm({ url }: { url?: string }) {
  const { auto } = useSubmissionMode();
  const router = useRouter();
  const [queued, setQueued] = useState("");
  if (queued) return <AutomationSetup count={1} track={() => router.push("/a/" + queued)} />;
  return <form action={async data => {
    const result = await createApplicationAction(data);
    if (typeof result === "object") return setQueued(result.id);
    window.dispatchEvent(new Event(result === "trial" ? "lazyapply:trial" : "lazyapply:limit"));
  }} className={url ? "flex flex-col items-center gap-1" : "panel lift flex flex-col gap-2 p-2 lg:flex-row md:items-center"}>
    {url ? <input type="hidden" name="url" value={url} /> : <LinkInput large />}
    {!url && <SubmissionSwitch />}
    <input type="hidden" name="autoSubmit" value={auto ? "yes" : "no"} />
    <SubmitButton pending="Starting" className={url ? "btn-primary h-8 min-w-26 text-xs" : "btn-primary h-12 px-5"}>{auto ? "Auto apply" : "Review first"}</SubmitButton>
  </form>;
}
