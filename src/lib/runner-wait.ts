import { cache } from "react";
import { automationPaused, scanDocs } from "./docs";
import type { Application, Notification } from "./store";

export const WAIT_MS = 10 * 60_000;
export function needsRunner(status: string | null, hasCode: boolean) {
  return status === "approved" || status === "submit_requested" || status === "filling" ||
    (status === "code_required" && hasCode);
}

export function updateWait(app: Application, now: string) {
  if (needsRunner(app.status, !!app.verificationCode)) app.runnerWaitSince ??= now;
  else delete app.runnerWaitSince;
}

// Load only timing and display fields. Never send verification codes to the client.
export const waitState = cache(async (uid: string) => {
  const docs = await scanDocs(`users/${uid}/applications/`, ["id", "status", "runnerWaitSince", "approvedAt", "job.company"]);
  const waiting = docs.flatMap(({ fields: f, updatedAt }) => {
    if (!f.id || !needsRunner(f.status, !!f.runnerWaitSince)) return [];
    const start = Date.parse(f.runnerWaitSince || (f.status === "approved" && f.approvedAt) || updatedAt);
    return Number.isFinite(start) ? [{ id: f.id, company: f["job.company"], due: start + WAIT_MS, status: f.status }] : [];
  });
  const now = Date.now();
  if (waiting.length && await automationPaused(uid)) return { waiting: [], preparing: false, now };
  const preparing = docs.some(d => ["queued", "fetching", "tailoring", "rendering"].includes(d.fields.status || "") &&
    now - Date.parse(d.updatedAt) < 360000);
  return { waiting, preparing, now };
});

// The persisted start time schedules the alert without a browser timer or background worker.
// Read receipts keep the same id for the entire wait. Resolved waits disappear automatically.
export function includeReminders(uid: string, notes: Notification[], waits: Awaited<ReturnType<typeof waitState>>["waiting"], now = Date.now()) {
  const result = notes.filter(n => n.kind !== "runner_wait");
  const read = new Set(notes.filter(n => n.read).map(n => n.id));
  for (const wait of waits) {
    if (wait.due > now) continue;
    const id = `wait-${wait.id}-${wait.due}`;
    result.push({ id, applicationId: wait.id, userId: uid, kind: "runner_wait", read: read.has(id),
      createdAt: new Date(wait.due).toISOString(),
      title: `${wait.company || "Application"} is still waiting for the runner`,
      body: "This application has been waiting for at least 10 minutes. Check the runner on your computer or connect an agent through MCP." });
  }
  return result.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}
