import type { Application } from "../store";

export const repeatedFailure = (app: Application) => app.status === "failed" && (app.failedAttempts ?? 0) >= 2;

export function recordFailure(app: Application) {
  if (app.status === "failed") return;
  app.failedAttempts = (app.failedAttempts ?? 0) + 1;
  app.status = "failed";
}

export function sampleContact(app: Application, email = "") {
  const sample = /@example\.(com|net|org)$/i;
  return sample.test(email.trim()) || app.questions.some(q =>
    /e-?mail/i.test(q.label) && sample.test(q.answer?.trim() || ""));
}

export function retryState(app: Application) {
  // Older failed records predate the counter. Their next failure is the second.
  app.failedAttempts ??= 1;
  const auto = app.retryAuto === true;
  delete app.retryAuto;
  delete app.error;
  delete app.autoSubmitApproval;
  delete app.approvedAt;
  if (!app.resumePdfUrl || !app.job) {
    app.status = "queued";
    app.autoAfterPrep = auto;
  } else if (app.questions.some(q => q.required && q.needsHuman)) {
    app.status = "ready";
    app.autoAfterAnswers = auto;
  } else {
    app.status = "approved";
    app.approvedAt = new Date().toISOString();
    if (auto) app.autoSubmitApproval = app.approvedAt;
  }
}
