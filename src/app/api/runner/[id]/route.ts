import { recordFailure, sampleContact } from "@/lib/apply/attempts";
import { runnerUserId } from "@/lib/auth";
import { getApplication, saveApplication, saveFile, getSettings, getProfile, addNotification, type ApplicationStatus, type QuestionState } from "@/lib/store";
import { Settings } from "@/lib/profile/types";
import { refreshAnswers, withProfileFallback } from "@/lib/apply/answers";
import { emailCodeRequired, emailFormFilled, emailSubmitted, reportEmailFailuresTo } from "@/lib/email";
import { getBank } from "@/lib/apply/bank";

const ALLOWED: ApplicationStatus[] = ["filling", "filled", "submitted", "failed", "approved", "code_required"];

/** Runner reports progress: status changes, notes, discovered questions, and the screenshot. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await runnerUserId();
  if (!uid) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const app = await getApplication(uid, id);
  if (!app) return new Response("Not found", { status: 404 });
  const body = (await req.json()) as { checkedApproval?: string; status?: ApplicationStatus; notes?: string[]; screenshotBase64?: string; error?: string; questions?: { label: string; required: boolean; type: string; options?: string[] }[] };
  const settings = withProfileFallback(Settings.parse((await getSettings(uid)) ?? {}), await getProfile(uid));
  const to = settings.notifyEmail || settings.email;
  reportEmailFailuresTo((message) => addNotification({ userId: uid, kind: "info", title: "Notification email not delivered", body: message }));

  if (app.status === "ready" || app.status === "submitted") return Response.json({ ok: true, application: app });
  // A restarted runner may refill a lost tab during an active submit.
  // Keep its slot until the actual submit result arrives.
  if (body.status && body.status !== "filling" &&
      !(body.status === "filled" && app.status === "filling" && !body.error && !body.questions?.length)) delete app.submitLease;
  const sampleEmail = sampleContact(app, settings.email);
  if (body.status === "failed") {
    if (app.status === "failed") return Response.json({ ok:true, application:app });
    app.retryAuto = app.status === "filling" && !!app.autoSubmitApproval && app.autoSubmitApproval === app.approvedAt;
    recordFailure(app);
  }
  if (body.status === "filled" && !body.error) delete app.failedAttempts;
  const hasRequiredQuestions = !!body.questions?.some(q => q.required);
  const pausedAuto = app.status === "filling" && !!app.autoSubmitApproval &&
    app.autoSubmitApproval === app.approvedAt && !body.error && hasRequiredQuestions;
  const send = !sampleEmail && app.status === "filling" && body.status === "filled" && !body.error && !body.notes?.some(n => /^(Ticked:|No answer for required:)|acknowledgement/i.test(n)) &&
    !!app.autoSubmitApproval && app.autoSubmitApproval === app.approvedAt &&
    body.checkedApproval === app.approvedAt && !hasRequiredQuestions &&
    !app.questions.some((q) => q.required && q.needsHuman);
  if (body.status === "filling") delete app.reviewReason;
  if (body.status === "filled" && !send && app.status === "filling") {
    app.reviewReason = app.autoSubmitApproval ? "check" : "manual";
  }
  if (body.status && body.status !== "filling") app.autoSubmitApproval = undefined;
  if (body.screenshotBase64) app.filledScreenshotUrl = await saveFile(`users/${uid}/screenshots/${id}-${Date.now()}.png`, Buffer.from(body.screenshotBase64, "base64"), "image/png");
  if (body.notes?.length) app.runnerNotes = [...(app.runnerNotes || []), ...body.notes].slice(-30);
  if (body.questions?.length) {
    const known = new Set(app.questions.map((q) => q.label.toLowerCase()));
    for (const q of body.questions) if (!known.has(q.label.toLowerCase())) app.questions.push({ id: q.label, label: q.label, required: q.required, type: q.type as QuestionState["type"], options: q.options, needsHuman: true });
    refreshAnswers(app, settings, await getBank(uid));
  }
  if (body.error) app.error = body.error;
  // A clean fill or a submit clears the reason a previous attempt failed.
  else if (body.status && ["filling", "filled", "submitted"].includes(body.status)) app.error = undefined;
  if (body.status && ALLOWED.includes(body.status)) {
    app.status = body.status;
    if (send) app.status = "submit_requested";
    else if (body.status === "submitted") { app.submittedAt = new Date().toISOString(); await saveApplication(app); await addNotification({ userId: uid, kind: "submitted", applicationId: id, title: `Submitted to ${app.job?.company}` }); await emailSubmitted(to, app); }
    else if (body.status === "filled" && app.questions.some(q => q.required && q.needsHuman)) {
      if (pausedAuto) {
        app.status = "ready";
        app.autoAfterAnswers = true;
        delete app.approvedAt;
      }
      await saveApplication(app);
      await addNotification({ userId: uid, kind: "needs_details", applicationId: id, title: `Answer questions for ${app.job?.company}`, body: pausedAuto ? "Save the remaining answers to continue Auto apply." : "Save your answers and approve a new fill." });
      return Response.json({ ok: true, application: app });
    }
    else if (body.status === "filled") {
      // Alert and email once per approval; a re-fill of the same approval only refreshes the screenshot.
      const fresh = !app.filledNotifiedAt || (app.approvedAt && app.approvedAt > app.filledNotifiedAt);
      await saveApplication(app);
      if (fresh) { app.filledNotifiedAt = new Date().toISOString(); await addNotification({ userId: uid, kind: "filled", applicationId: id, title: `${app.job?.company} form is filled`, body: "Check the screenshot, then press Submit." }); await emailFormFilled(to, app); }
    }
    else if (body.status === "code_required") {
      app.codeRequestedAt = new Date().toISOString(); app.verificationCode = undefined;
      await saveApplication(app);
      await addNotification({ userId: uid, kind: "code_required", applicationId: id, title: `Enter the verification code for ${app.job?.company}`, body: body.error || "Greenhouse emailed you an 8-character code. Type it on the application page." });
      await emailCodeRequired(to, app);
    }
    else if (body.status === "failed") await addNotification({ userId: uid, kind: "failed", applicationId: id, title: `Filling failed for ${app.job?.company}`, body: body.error });
  }
  await saveApplication(app);
  return Response.json({ ok: true, application: app });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await runnerUserId();
  if (!uid) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const app = await getApplication(uid, id);
  return app ? Response.json(app) : new Response("Not found", { status: 404 });
}
