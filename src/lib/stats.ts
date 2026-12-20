import { sampleContact } from "./apply/attempts";
import type { Application } from "./store";

export function summarize(apps: Application[]) {
  const by = (pred: (a: Application) => boolean) => apps.filter(pred).length;
  return {
    total: apps.length,
    submitted: by((a) => a.status === "submitted"),
    awaitingSubmit: by((a) => a.status === "filled" && !blockedBeforeSubmit(a) && !sampleContact(a)),
    needsDetails: by((a) => (a.status === "code_required" && !a.verificationCode) || (a.status === "ready" && requiredOpenQuestions(a).length > 0) || blockedBeforeSubmit(a)),
    readyToApprove: by((a) => a.status === "ready" && !sampleContact(a) && !requiredOpenQuestions(a).length),
    inProgress: by((a) => ["queued", "fetching", "tailoring", "rendering", "approved", "filling", "submit_requested"].includes(a.status) || (a.status === "code_required" && !!a.verificationCode)),
    failed: by((a) => a.status === "failed"),
    unsupported: by((a) => a.status === "unsupported")
  };
}
export const openQuestions = (a: Application) => a.questions.filter((q) => q.needsHuman);
export const requiredOpenQuestions = (a: Application) => openQuestions(a).filter((q) => q.required);
/** Filled, but the runner (or the site itself) named required fields it could not answer: Submit would only fail again. */
export const blockedBeforeSubmit = (a: Application) => a.status === "filled" && requiredOpenQuestions(a).length > 0;
