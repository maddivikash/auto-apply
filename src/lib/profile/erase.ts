import { delDoc, eraseResumeFiles } from "../docs";
import { getSettings, listApplications, saveApplication, saveSettings, type Application } from "../store";
import { Settings } from "./types";
import { markStale } from "../apply/stale";

export const hasResume = (a: Application) => !!(a.resume || a.resumePdfUrl || a.variants);

export async function eraseSelected(uid: string, profile: boolean, all: boolean, ids: string[]) {
  if (!profile && !all && !ids.length) return "Select something to delete.";
  const apps = await listApplications(uid);
  const chosen = new Set(ids);
  const targets = apps.filter(a => hasResume(a) && (all || chosen.has(a.id)));
  if (!all && chosen.size !== targets.length) return "Your resume list changed. Reload the page and try again.";
  for (const a of apps) {
    if (!profile && !all && !chosen.has(a.id)) continue;
    markStale(a);
    if (["queued", "fetching", "tailoring", "rendering", "filling", "submit_requested"].includes(a.status) ||
        (a.status === "code_required" && a.verificationCode)) {
      return "An application is still processing. Wait for it to finish, then try again.";
    }
  }
  if (all || chosen.size) await eraseResumeFiles(uid, all ? "all" : chosen);
  for (const a of apps) {
    const remove = targets.includes(a);
    const cancelPending = profile && a.autoAfterAnswers;
    if (remove || cancelPending) delete a.autoAfterAnswers;
    if (remove) {
      delete a.resume; delete a.resumePdfUrl; delete a.variants; delete a.match;
      delete a.resumeChoice; delete a.resumeWarnings; delete a.scale; delete a.editedAt;
      delete a.trims; delete a.revisionNotes; delete a.headline; delete a.fitNotes;
    }
    if ((profile || remove) && ["approved", "filled", "code_required"].includes(a.status)) {
      a.status = "ready";
      delete a.approvedAt; delete a.verificationCode; delete a.codeRequestedAt;
      delete a.autoSubmitApproval; delete a.autoAfterPrep;
    } else if (!remove && !cancelPending) continue;
    if (remove && a.status !== "submitted" && a.status !== "unsupported") {
      a.status = "failed";
      a.error = "Resume deleted. Regenerate it before applying.";
    }
    await saveApplication(a);
  }
  if (all) await delDoc(`users/${uid}/manual-resume.json`);
  if (profile) {
    const s = await getSettings(uid);
    if (s) await saveSettings(uid, Settings.parse({
      runnerToken: s.runnerToken, apiKey: s.apiKey, resumeDefault: s.resumeDefault,
      resumeTemplate: s.resumeTemplate, planOfferSeenAt: s.planOfferSeenAt
    }));
    await delDoc(`users/${uid}/answer-bank.json`);
    await delDoc(`users/${uid}/profile.json`);
  }
  return null;
}
