/**
 * The app's state, as JSON documents namespaced per user (see docs.ts for the backends), plus
 * binary files (PDFs, screenshots) in Vercel Blob.
 */
import { updateWait, waitState, includeReminders } from "./runner-wait";
import { put } from "@vercel/blob";
import { readFileSync } from "node:fs";
import { nanoid } from "nanoid";
import { cache } from "react";
import { insertApplications, removeChargedApplication, getDoc, putDoc, listDocs, delDoc, putFile, getFile, backend } from "./docs";
import type { JobPosting, JobQuestion } from "./jobs/fetch";
import type { TailoredResume } from "./resume/schema";
import type { Match } from "./resume/match";
import type { TemplateId } from "./resume/templates";
import type { Profile, Settings } from "./profile/types";

export type ResumeVariant = { resume: TailoredResume; pdfUrl: string; match: Match; headline?: string; trims: string[]; scale?: number };

/** `saved` answers come from the answer bank; `fromDraft` marks a user answer that was an accepted AI draft (never banked). */
export type QuestionState = JobQuestion & { answer?: string; source?: "profile" | "rule" | "user" | "ai" | "saved"; needsHuman: boolean; fromDraft?: boolean };

export type ApplicationStatus =
  | "queued" | "fetching" | "unsupported" | "tailoring" | "rendering" | "ready"
  | "approved" | "filling" | "filled" | "submit_requested" | "code_required" | "submitted" | "failed";

/** Copy a variant into the fields the rest of the app reads. */
export function applyResumeChoice(app: Application, choice: "tailored" | "full") {
  const v = app.variants?.[choice];
  if (!v) return;
  app.resumeChoice = choice; app.resume = v.resume; app.resumePdfUrl = v.pdfUrl; app.match = v.match; app.headline = v.headline; app.trims = v.trims; app.scale = v.scale;
}

export type Application = {
  id: string;
  userId: string;
  source?: "mcp";
  url: string;
  createdAt: string;
  updatedAt: string;
  status: ApplicationStatus;
  error?: string;
  job?: Omit<JobPosting, "description"> & { descriptionPreview: string };
  jdSummary?: string;
  fitNotes?: string[];
  headline?: string;
  resume?: TailoredResume;
  resumePdfUrl?: string;
  resumeWarnings?: string[];
  trims?: string[];
  /** Type scale the active PDF was rendered at after fitting to one page, so previews match it. */
  scale?: number;
  /** Keyword match with the job for the active resume: `tailored` is the active PDF's score, `profile` the raw profile text's. */
  match?: Match;
  /** Both rendered versions, so the user can switch. The active one is copied into resume, resumePdfUrl, match, headline. */
  variants?: { tailored: ResumeVariant; full: ResumeVariant };
  /** Which variant is active. Defaults to whichever scored higher. */
  resumeChoice?: "tailored" | "full";
  /** Template this application's PDFs are rendered with. Unset means the user's default from Settings. */
  template?: TemplateId;
  /** The full job description, kept so the resume editor can score edits live. Older applications only have descriptionPreview. */
  jobDescription?: string;
  /** Set when the user edited the active resume by hand in the editor. */
  editedAt?: string;
  /** What the user asked to change on the last Regenerate. Fed to the tailoring step with the previous version. */
  revisionNotes?: string;
  questions: QuestionState[];
  emailedAt?: string;
  runnerWaitSince?: string;
  approvedAt?: string;
  autoSubmitApproval?: string;
  reviewReason?: "check" | "manual";
  autoAfterPrep?: boolean;
  failedAttempts?: number;
  submitLease?: number;
  retryAuto?: boolean;
  /** Only set when a user-selected Auto apply pauses for missing answers. */
  autoAfterAnswers?: boolean;
  filledScreenshotUrl?: string;
  runnerNotes?: string[];
  /** When the "form is filled" alert and email last went out, so re-fills do not repeat them. */
  filledNotifiedAt?: string;
  /** Greenhouse emailed the applicant a code at submit time; the runner waits for it. */
  codeRequestedAt?: string;
  /** The code the user typed in the app. The runner enters it, then clears it. */
  verificationCode?: string;
  submittedAt?: string;
};

export type Notification = {
  id: string;
  userId: string;
  createdAt: string;
  kind: "runner_wait" | "ready" | "needs_details" | "filled" | "code_required" | "submitted" | "failed" | "unsupported" | "info";
  title: string;
  body?: string;
  applicationId?: string;
  read: boolean;
};

const putJson = (path: string, value: unknown) => putDoc(path, value);
const getJson = <T,>(path: string) => getDoc<T>(path);
const listJson = <T,>(prefix: string) => listDocs<T>(prefix);
const delJson = (path: string) => delDoc(path);

// ---- applications -----------------------------------------------------------
const appKey = (userId: string, id: string) => `users/${userId}/applications/${id}.json`;

export function requireAnswers(app: Application) {
  if (!["approved", "submit_requested", "filled"].includes(app.status) ||
      !app.questions.some(q => q.required && q.needsHuman)) return false;
  app.status = "ready";
  delete app.approvedAt;
  delete app.autoSubmitApproval;
  return true;
}

/** Called only after an answer write. Reading a page never grants approval. */
export async function saveAnsweredApplication(app: Application) {
  if (app.autoAfterAnswers && app.status === "ready" && app.job && app.resumePdfUrl &&
      !app.error && !app.submittedAt && !app.questions.some(q => (q.required && q.needsHuman) ||
        (q.required && q.type !== "file" && !q.answer?.trim()))) {
    app.status = "approved";
    app.approvedAt = app.autoSubmitApproval = new Date().toISOString();
  }
  await saveApplication(app);
}

export async function saveApplication(app: Application) {
  if (app.status !== "ready") delete app.autoAfterAnswers;
  requireAnswers(app);
  app.updatedAt = new Date().toISOString();
  updateWait(app, app.updatedAt);
  await putJson(appKey(app.userId, app.id), app);
}
export const getApplication = async (userId: string, id: string) => {
  const app = await getJson<Application>(appKey(userId, id));
  if (app) requireAnswers(app);
  return app;
};
export async function listApplications(userId: string) {
  const apps = await listJson<Application>(`users/${userId}/applications/`);
  apps.forEach(requireAnswers);
  return apps.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export const deleteApplication = (userId: string, id: string) => removeChargedApplication(userId, id);

export function queueApplications(uid: string, apps: Application[]) {
  for (const app of apps) updateWait(app, app.updatedAt);
  return insertApplications(uid, apps);
}

// ---- profile and settings ---------------------------------------------------
/** Read once per request: the app layout and the page both need it. (Outside a render, cache() is a pass-through.) */
export const getProfile = cache((userId: string) => getJson<Profile>(`users/${userId}/profile.json`));
export const saveProfile = (userId: string, p: Profile) => putJson(`users/${userId}/profile.json`, p);
export const getSettings = cache((userId: string) => getJson<Settings>(`users/${userId}/settings.json`));
export const saveSettings = (userId: string, s: Settings) => putJson(`users/${userId}/settings.json`, s);

// ---- runner tokens ----------------------------------------------------------
export const saveRunnerToken = (token: string, userId: string) => putJson(`runner-tokens/${token}.json`, { userId, createdAt: new Date().toISOString() });
export const userForRunnerToken = async (token: string) => (await getJson<{ userId: string }>(`runner-tokens/${token}.json`))?.userId ?? null;
export const deleteRunnerToken = (token: string) => delJson(`runner-tokens/${token}.json`);

// ---- connector API keys (Connect page; used by custom connectors and scripts) --------------
export const saveApiKey = (key: string, userId: string) => putJson(`api-keys/${key}.json`, { userId, createdAt: new Date().toISOString() });
export const userForApiKey = async (key: string) => (await getJson<{ userId: string }>(`api-keys/${key}.json`))?.userId ?? null;
export const deleteApiKey = (key: string) => delJson(`api-keys/${key}.json`);

// ---- notifications ----------------------------------------------------------
export async function addNotification(n: Omit<Notification, "id" | "createdAt" | "read">) {
  // One live alert per kind and application: a repeat replaces the unread one instead of stacking.
  if (n.applicationId) {
    const dup = (await listJson<Notification>(`users/${n.userId}/notifications/`)).find((x) => !x.read && x.kind === n.kind && x.applicationId === n.applicationId);
    if (dup) { await putJson(`users/${n.userId}/notifications/${dup.id}.json`, { ...dup, ...n, createdAt: new Date().toISOString() }); return; }
  }
  const full: Notification = { ...n, id: nanoid(10), createdAt: new Date().toISOString(), read: false };
  await putJson(`users/${n.userId}/notifications/${full.id}.json`, full);
}
export const listNotifications = cache(async (userId: string) => {
  const [notes, state] = await Promise.all([listJson<Notification>(`users/${userId}/notifications/`), waitState(userId)]);
  return includeReminders(userId, notes, state.waiting);
});
export async function markNotificationsRead(userId: string, ids?: string[]) {
  const all = await listNotifications(userId);
  await Promise.all(all.filter((n) => !n.read && (!ids || ids.includes(n.id))).map((n) => putJson(`users/${userId}/notifications/${n.id}.json`, { ...n, read: true })));
}

// ---- files ------------------------------------------------------------------
/**
 * Store a binary (PDF, screenshot). Returns a URL the app can turn back into bytes: a public Blob URL
 * on the Blob backend, otherwise an internal app:// path served through the application's own routes.
 */
export async function saveFile(path: string, data: Buffer, contentType: string): Promise<string> {
  if (backend() === "blob") {
    const blob = await put(path, data, { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType });
    return blob.url;
  }
  await putFile(path, data, contentType);
  return `app://${path}`;
}
export async function readFileUrl(url: string): Promise<Uint8Array> {
  if (url.startsWith("app://")) { const f = await getFile(url.slice(6)); if (!f) throw new Error(`File not found: ${url}`); return f.data; }
  if (url.startsWith("file://")) return new Uint8Array(readFileSync(url.slice(7)));
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`File fetch ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
/** Browser-openable URL for a stored file: public Blob URLs as-is, internal files through the app's route. */
export const fileHref = (appId: string, kind: "pdf" | "screenshot", url?: string) => (!url || url.startsWith("app://") || url.startsWith("file://") ? `/api/applications/${appId}/${kind}` : url);
