import { recordFailure } from "./attempts";
import { fetchJob, UnsupportedJobUrl } from "../jobs/fetch";
import { tailorResume, sanitize, validate } from "../resume/tailor";
import { renderPdf } from "../resume/render";
import { profileAsResume } from "../resume/default";
import { discoverFormQuestions } from "./form-questions";
import { draftAnswers } from "./draft";
import { matchResume } from "../resume/match";
import { questionStates, refreshAnswers, withProfileFallback } from "./answers";
import { getApplication, saveApplication, saveFile, getProfile, getSettings, addNotification, applyResumeChoice, type Application } from "../store";
import { Settings } from "../profile/types";
import { launchBrowser } from "../browser";
import { emailNotPossible, emailResumeReady, reportEmailFailuresTo } from "../email";
import { resumeFileName } from "../resume/filename";
import { getBank } from "./bank";
import type { Profile } from "../profile/types";

/** Everything between "link pasted" and "resume ready". Safe to re-run: it overwrites. */
export async function processApplication(userId: string, id: string): Promise<void> {
  const app = await getApplication(userId, id);
  if (!app) throw new Error(`application ${id} not found`);
  const auto = app.status === "queued" && app.autoAfterPrep;
  app.autoAfterPrep = undefined;
  const t0 = Date.now();
  let last = t0;
  const step = async (status: Application["status"]) => {
    const now = Date.now();
    console.log(`application ${id}: ${app.status} took ${((now - last) / 1000).toFixed(1)}s, now ${status} (${((now - t0) / 1000).toFixed(1)}s total)`);
    last = now; app.status = status; await saveApplication(app);
  };

  // One Chromium for every render in this run: launching on Vercel costs seconds each time. renderPdf closes what it
  // is given, so it gets a handle whose close() is a no-op; the real browser is closed at the end.
  let realBrowser: Awaited<ReturnType<typeof launchBrowser>> | null = null;
  const sharedLaunch = async () => {
    realBrowser ??= await launchBrowser();
    return new Proxy(realBrowser, { get: (t, k) => (k === "close" ? async () => {} : Reflect.get(t, k as keyof typeof t)) });
  };
  // Vercel gives this run 300 s. Retries and extras are skipped when the clock gets short; the run must end with a result.
  const BUDGET_MS = 240_000;
  const timeLeft = () => BUDGET_MS - (Date.now() - t0);

  try {
    const profile = await getProfile(userId);
    if (!profile) throw new Error("Add your profile first (Profile page) so the resume has something to work from.");
    const settings = withProfileFallback(Settings.parse((await getSettings(userId)) ?? {}), profile);
    const bank = await getBank(userId);
    const to = settings.notifyEmail || settings.email;
    reportEmailFailuresTo((message) => addNotification({ userId, kind: "info", title: "Notification email not delivered", body: message }));

    await step("fetching");
    let job;
    try { job = await fetchJob(app.url); }
    catch (e) {
      if (e instanceof UnsupportedJobUrl) {
        app.error = e.message; await step("unsupported");
        await addNotification({ userId, kind: "unsupported", title: "Link not supported", body: app.url, applicationId: id });
        await emailNotPossible(to, app, e.message);
        return;
      }
      throw e;
    }
    const { description, ...rest } = job;
    app.job = { ...rest, descriptionPreview: description.slice(0, 1500) };
    // Answers first from what is known; the form's own questions (Lever, Ashby) and the AI drafts arrive in parallel with the resume.
    const kept = new Map(app.questions.filter((q) => (q.source === "user" || q.source === "ai") && q.answer).map((q) => [q.label.toLowerCase(), q]));
    const withKept = (qs: ReturnType<typeof questionStates>) => qs.map((q) => { const t = kept.get(q.label.toLowerCase()); return t ? { ...q, answer: t.answer, source: t.source, needsHuman: false } : q; });
    app.questions = withKept(questionStates(job.questions, settings, job.location, bank, job.company));
    const questionsTask = (async () => {
      if (job.board !== "greenhouse") {
        try {
          const found = await discoverFormQuestions(job.applyUrl, sharedLaunch);
          const known = new Set(job.questions.map((q) => q.label.toLowerCase()));
          for (const q of found) if (!known.has(q.label.toLowerCase())) job.questions.push(q);
          app.questions = withKept(questionStates(job.questions, settings, job.location, bank, job.company));
          console.log(`application ${id}: ${found.length} form questions discovered on ${job.board}`);
        } catch (e) { console.warn(`application ${id}: could not read the form's questions:`, (e as Error).message); }
      }
      try { const n = await draftAnswers(job, profile, app.questions, settings); if (n) console.log(`application ${id}: drafted ${n} free-text answer(s), awaiting confirmation`); }
      catch (e) { console.warn(`application ${id}: drafting failed:`, (e as Error).message); }
    })();

    const renderProfile = resumeProfileFor(profile, job.title, description);
    if (!renderProfile.website && profile.website) console.log(`application ${id}: website left off the resume (not a founding-style role)`);
    const template = app.template ?? settings.resumeTemplate;
    app.jobDescription = description.slice(0, 20000);

    // Tailor, render, measure. A tailored resume that matches the posting worse than the raw profile is
    // a regression, so retry with the dropped terms called out and keep whichever attempt scores best.
    const attempt = async (notes?: string, previous?: typeof app.resume) => {
      await step("tailoring");
      const result = await tailorResume(job, profile, { notes, previous });
      await step("rendering");
      const rendered = await renderPdf(sanitize(result.resume), renderProfile, sharedLaunch, template);
      return { result, rendered, match: matchResume(description, rendered.resume, profile, job.company) };
    };
    let best = await attempt(app.revisionNotes, app.resume);
    const MAX_RETRIES = 2;
    let retries = 0;
    while (best.match.tailored < best.match.profile && retries < MAX_RETRIES && timeLeft() > 90_000) {
      retries++;
      console.log(`application ${id}: tailored match ${best.match.tailored} < profile ${best.match.profile}, retry ${retries}`);
      const notes = [
        app.revisionNotes?.trim(),
        `Keyword check: this version matches ${best.match.tailored}% of the job's terms while the untailored full profile matches ${best.match.profile}%, so the selection dropped material that was relevant. Fix it by selection, not rewriting: bring back the master bullets, projects and skill items that already contain these terms, and keep everything already matched: ${best.match.missing.slice(0, 15).join(", ")}. Do not rephrase bullets into the job's words, do not add terms that are not in the master, and keep the overfitting limits from the writing rules.`
      ].filter(Boolean).join("\n\n");
      const next = await attempt(notes, best.rendered.resume);
      if (next.match.tailored > best.match.tailored) best = next;
    }
    // A regenerate without instructions must beat the version it replaces, otherwise the previous tailored
    // resume stays: the model samples differently each run, and a worse sample is not an improvement.
    const previous = !app.revisionNotes?.trim() ? app.variants?.tailored : undefined;
    let keptPrevious = false;
    if (previous && previous.match.tailored > best.match.tailored) {
      await step("rendering");
      const again = await renderPdf(previous.resume, renderProfile, sharedLaunch, template);
      best = { result: { ...best.result, resume: { ...best.result.resume, headline: previous.headline }, fitNotes: app.fitNotes || best.result.fitNotes }, rendered: again, match: matchResume(description, again.resume, profile, job.company) };
      keptPrevious = true;
      console.log(`application ${id}: regenerated version scored lower (${previous.match.tailored} before); previous tailored resume kept`);
    }
    const { result, rendered } = best;
    // The full profile laid out as-is is always rendered too, so the user can switch and so a tailored
    // version that scores lower than the plain resume is never the default.
    await step("rendering");
    const plain = await renderPdf(profileAsResume(profile), renderProfile, sharedLaunch, template);
    const plainMatch = matchResume(description, plain.resume, profile, job.company);
    const [tailoredUrl, fullUrl] = await Promise.all([
      saveFile(`users/${userId}/resumes/${id}.pdf`, rendered.pdf, "application/pdf"),
      saveFile(`users/${userId}/resumes/${id}-full.pdf`, plain.pdf, "application/pdf")
    ]);
    app.variants = {
      tailored: { resume: rendered.resume, pdfUrl: tailoredUrl, match: best.match, headline: result.resume.headline, trims: rendered.trims, scale: rendered.scale },
      full: { resume: plain.resume, pdfUrl: fullUrl, match: plainMatch, headline: profile.roles[0]?.title, trims: plain.trims, scale: plain.scale }
    };
    // The user's preference decides which version is attached; "best" picks by score. Both stay available.
    const pref = settings.resumeDefault;
    const choice: "tailored" | "full" = pref === "original" ? "full" : pref === "tailored" ? "tailored" : best.match.tailored >= plainMatch.tailored ? "tailored" : "full";
    applyResumeChoice(app, choice);
    app.jdSummary = result.jdSummary;
    const delta = best.match.tailored - plainMatch.tailored;
    const compare = `tailored ${best.match.tailored}%, original ${plainMatch.tailored}%`;
    app.fitNotes = choice === "tailored" ? result.fitNotes : [pref === "original"
      ? `Your original resume is attached, as set in your preferences (${compare}). Switch to the tailored version on this page if you want it for this one.`
      : `Tailoring did not improve the keyword match for this posting (${compare}), so your original resume is attached. You can switch to the tailored version on this page.`];
    const notice = pref === "original" && delta > 0
      ? [`The tailored version scores ${delta} point${delta === 1 ? "" : "s"} higher than your original for this posting (${compare}). Your preference keeps the original; switch above if you want the tailored one here.`]
      : pref === "tailored" && delta < 0
        ? [`Your original resume scores ${-delta} point${delta === -1 ? "" : "s"} higher than the tailored one for this posting (${compare}). Your preference keeps the tailored one; switch above if you want the original here.`]
        : choice === "full" && pref === "best"
          ? [`We could not find a tailored version that matches this posting better than your original (${compare} after ${retries + 1} attempts), so the original is attached. Switch above if you prefer the tailored one.`]
          : best.match.tailored < best.match.profile ? [`Keyword match ${best.match.tailored}% is below your raw profile text's ${best.match.profile}%, but still above the original once fitted to one page (${plainMatch.tailored}%).`] : [];
    const sparse = rendered.sparse ? ["Your profile is on the light side, so the type was enlarged to fill the page. Add a few more bullets or a project on the Profile page for a denser resume."] : [];
    const keptNote = keptPrevious ? ["The regenerated resume did not score higher than the one you already had, so the previous tailored version was kept. Add a note to Regenerate if you want a specific change regardless of score."] : [];
    app.resumeWarnings = [...result.warnings, ...validate(rendered.resume, profile), ...sparse, ...notice, ...keptNote].filter((w, i, a) => a.indexOf(w) === i);
    await questionsTask;
    // Another application may have supplied answers during resume generation.
    refreshAnswers(app, settings, await getBank(userId));
    app.error = undefined;
    app.editedAt = undefined;
    const open = app.questions.filter((q) => q.required && q.needsHuman).length;
    if (auto && !open && app.resumePdfUrl && app.job) {
      app.approvedAt = app.autoSubmitApproval = new Date().toISOString();
      await step("approved");
      // The runner may have picked this up immediately. Never overwrite its progress.
      return;
    }
    app.autoAfterAnswers = !!(auto && open && app.resumePdfUrl && app.job);
    await step("ready");
    await addNotification({ userId, kind: open ? "needs_details" : "ready", applicationId: id, title: `Resume ready for ${job.company}`, body: app.autoAfterAnswers ? "Save the remaining answers to continue Auto apply." : open ? `${open} question${open > 1 ? "s" : ""} need your answer before approval.` : "All form questions have answers. Review and approve." });
    await emailResumeReady(to, app, rendered.pdf, resumeFileName(profile.name));
    // A user may have saved answers or approved while the email was in flight.
    const latest = await getApplication(userId, id);
    if (latest?.status === "ready" && latest.updatedAt === app.updatedAt) {
      latest.emailedAt = new Date().toISOString();
      await saveApplication(latest);
    }
  } catch (e) {
    app.error = e instanceof Error ? e.message : String(e);
    if (app.status === "ready") { console.error("Ready notification failed", e); return; }
    app.retryAuto = !!auto;
    recordFailure(app);
    await step("failed");
    await addNotification({ userId, kind: "failed", applicationId: id, title: `Could not prepare ${app.job?.company || "application"}`, body: app.error });
    console.error(`application ${id} failed:`, e);
  } finally {
    await (realBrowser as Awaited<ReturnType<typeof launchBrowser>> | null)?.close().catch(() => {});
  }
}

/**
 * The personal website goes on the resume only for roles that prize building things alone: founding
 * engineer, first hire, zero-to-one. Everywhere else the header stays to LinkedIn and GitHub.
 */
const FOUNDING = /founding (engineer|team|member)|first (engineer|engineering hire|hire)|founder|0\s*(to|->|\u2192)\s*1\b|zero[- ]to[- ]one|from scratch|from the ground up|greenfield|indie hacker|solo (builder|founder)/i;
export function resumeProfileFor(profile: Profile, jobTitle: string, description: string): Profile {
  return FOUNDING.test(`${jobTitle} ${description}`) ? profile : { ...profile, website: "" };
}
