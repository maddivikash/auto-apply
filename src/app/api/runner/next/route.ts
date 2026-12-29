import { applicationBalance, claimSubmission } from "@/lib/docs";
import { sampleContact } from "@/lib/apply/attempts";
import { runnerUserId } from "@/lib/auth";
import { listApplications, getSettings, getProfile, saveApplication } from "@/lib/store";
import { Settings } from "@/lib/profile/types";
import { refreshAnswers, withProfileFallback } from "@/lib/apply/answers";
import { markRunnerSeen } from "@/lib/runner-link";
import { getBank } from "@/lib/apply/bank";

/** The local runner polls this. Returns the user's work plus the answers it needs to fill forms. */
export async function GET(req: Request) {
  const uid = await runnerUserId();
  if (!uid) return new Response("Unauthorized", { status: 401 });
  // Lets the Runner page say "connected, last seen a minute ago" instead of showing setup steps.
  await markRunnerSeen(uid, req.headers.get("x-runner-client") || "runner").catch(() => {});
  const [apps, settings, profile] = await Promise.all([listApplications(uid), getSettings(uid), getProfile(uid)]);
  const work = apps.filter((a) => a.status === "approved" || a.status === "submit_requested" || (a.status === "code_required" && !!a.verificationCode));
  const merged = withProfileFallback(Settings.parse(settings ?? {}), profile);
  if (work.length) {
    const { used, cap } = await applicationBalance(uid);
    if (used >= cap) return Response.json({ work: [], settings: merged });
  }
  // Rule answers were computed when the application was prepared; recompute them now so a changed
  // standing answer, or a corrected rule, reaches the form without a regenerate. User answers stay.
  if (work.length) {
    const bank = await getBank(uid);
    await Promise.all(work.filter((a) => refreshAnswers(a, merged, bank)).map((a) => saveApplication(a)));
  }
  for (const app of work) {
    if (app.status !== "ready" && sampleContact(app, merged.email)) {
      // Only preserve Auto apply when the stored approval explicitly authorized it.
      app.autoAfterAnswers = app.status === "approved" && !!app.approvedAt && app.autoSubmitApproval === app.approvedAt;
      app.status = "ready";
      delete app.approvedAt;
      delete app.autoSubmitApproval;
      await saveApplication(app);
    }
  }
  // Send one final action per poll. Older runners may stop processing a batch
  // as soon as a fill succeeds, so never lease a submission behind another job.
  for (const app of work) {
    if ((app.status === "submit_requested" || app.status === "code_required") &&
        await claimSubmission(uid, app.id, app.status)) {
      return Response.json({ work: [runnerPayload(app)], settings: merged });
    }
  }
  return Response.json({ work: work.filter(a => a.status === "approved").slice(0, 1).map(runnerPayload), settings: merged });
}

function runnerPayload<T extends { questions: { source?: string; needsHuman: boolean; answer?: string }[] }>(app: T): T {
  return { ...app, questions: app.questions.map(q => q.source === "ai" && q.needsHuman ? { ...q, answer: undefined } : q) };
}
