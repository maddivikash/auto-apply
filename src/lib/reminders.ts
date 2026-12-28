import type { Application } from "./store";
import { requiredOpenQuestions } from "./stats";
import { sampleContact, repeatedFailure } from "./apply/attempts";
import { needsRunner } from "./runner-wait";

export const DAY = 86400000;
export const origin = "https://lazyapply.online";
export function eligible(joined: number, start: number, now: number) {
  return joined > start && now - joined >= DAY;
}

function draft(kind: string, since: number, subject: string, body: string, action: string, path: string, id = "") {
  return { key: [kind, id].filter(Boolean).join("-"), since, subject, body, action, url: origin + path };
}

function applicationDraft(a: Application, seen: number, email: string) {
  if (a.submittedAt || a.status === "submitted" || a.source === "mcp") return;
  const path = "/a/" + encodeURIComponent(a.id);
  const job = [a.job?.title, a.job?.company].filter(Boolean).join(" at ") || "this job";
  const since = Date.parse(a.updatedAt);
  const message = (kind: string, subject: string, body: string, action: string, link = path) =>
    draft(kind, since, subject, body, action, link, a.id);
  if (a.status === "unsupported") return draft("link", since, "Try a direct job link",
    "We couldn’t open your last link. Paste the original Greenhouse, Lever or Ashby posting to get started.", "Paste a new link", "/dashboard");
  if (a.status === "failed") return message("failed", "Check your application before retrying",
    "We couldn’t confirm submission for " + job + ". Check the employer’s site first to avoid applying twice.", repeatedFailure(a) ? "Review manual options" : "Review and retry");
  if (sampleContact(a,email)) return;
  if (a.status === "code_required" && !a.verificationCode)
    return message("code","Check your application verification",
      "Greenhouse requested a code for " + job + ". Open the application to check the next step. The original code may have expired.", "Check verification", path + "?focus=top-code#top-code");
  if (a.status === "ready" || a.status === "filled") {
    const count = requiredOpenQuestions(a).length;
    if (count) return message("answers","Your application needs " + count + (count === 1 ? " answer" : " answers"),
      "Your application for " + job + " is waiting for your answers. Complete the required fields to continue." +
      (a.autoAfterAnswers ? " Auto apply may submit once your answers are saved and checks pass." : ""), "Answer questions", path + "?focus=answers#answers");
    if (a.status === "filled") return message("submit","Your application is ready to submit",
      "The form for " + job + " is filled in. Review it and select Submit application when you’re ready.", "Review form");
    if (a.resumePdfUrl && a.job) return message("review","Your tailored resume is ready for review",
      "Review your resume and answers for " + job + ". Choose Fill and submit to apply, or Fill only to review the form first.", "Review application");
  }
  if (needsRunner(a.status, !!a.verificationCode)) {
    const reconnect = seen > 0;
    const wait = Math.max(Date.parse(a.runnerWaitSince || a.updatedAt), seen);
    return draft("runner", wait,
      reconnect ? "Restart your runner to continue" : "Connect your runner to continue",
      "Your application for " + job + " is pending. " + (reconnect ? "Restart" : "Set up") +
      " the Lazy Apply runner on your computer and leave it open. It will continue with the steps you approved.",
      reconnect ? "Restart runner" : "Set up runner", "/runner", String(wait));
  }
}

export type Draft = ReturnType<typeof draft>;
export function choose(now: number, joined: number, profile: number | null, apps: Application[], seen: number,
  email: string, history: Map<string,number>) {
  if ([...history.values()].some(at => now - at < DAY)) return;
  const candidates = profile === null ? [draft("upload",joined,"Find jobs that match your resume",
    "Upload your resume so Lazy Apply can match you with relevant jobs and tailor your resume for each role.", "Upload resume", "/profile?welcome=1")]
    : !apps.length ? [draft("first",profile,"Ready to start your first application?",
      "Your profile is ready. Paste a job link or choose a matching role to get a tailored resume.", "Start an application", "/dashboard")]
    : apps.map(a => applicationDraft(a,seen,email));
  return candidates.filter((d): d is Draft => !!d && now - d.since >= DAY && !history.has(d.key))
    .sort((a,b) => b.since - a.since)[0];
}

export function render(d: Draft, name = "") {
  const esc = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const prefs = origin + "/reminders";
  const greeting = "Hi " + (name.trim() || "there") + ",";
  const kind = d.key.split("-")[0];
  const status: Record<string,string> = {
    upload:"Getting started", first:"Profile ready", answers:"Answers needed", review:"Review needed",
    runner:d.action.startsWith("Restart") ? "Runner offline" : "Runner setup", submit:"Final review",
    code:"Verification", failed:"Submission check", link:"Job link"
  };
  const tips:Record<string,string> = {
    upload:"Use the resume you already have. You can edit the imported details before you apply.",
    first:"Have a posting in mind? Copy the URL from the employer’s careers page.",
    answers:"Your answers are saved with this application. You can reuse matching answers on future forms.",
    review:"Check your contact details and work history before you approve the application.",
    runner:"Open this email on the computer you’ll use to apply. Keep the runner window open while it works.",
    submit:"If you already applied on the employer’s site, mark the application as submitted in Lazy Apply.",
    code:"Enter the code only on your application page. Never share it by email.",
    failed:"Look for a confirmation email from the employer before you try again.",
    link:"Use the link to one open position, rather than a list of search results."
  };
  const tip = tips[kind];
  return {
    from: "Lazy Apply <reminder@lazyapply.online>", subject: d.subject,
    text: `${greeting}\n\n${d.body}\n\n${d.action} — ${d.url}\n\n${tip}\n\nLazy Apply\nTurn off reminders — ${prefs}`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.subject)}</title>
<style>@media only screen and (max-width:480px){.inner{padding:24px 22px!important}h1{font-size:26px!important}.shell{padding:14px 9px!important}}</style></head>
<body style="margin:0;background:#f4f2ed;color:#142728;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(d.body)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f2ed"><tr><td align="center" class="shell" style="padding:30px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;text-align:left;background:white;border-radius:18px;border:1px solid #e2e1db">
<tr><td class="inner" bgcolor="#102b2b" style="padding:26px 36px;border-radius:17px 17px 0 0;color:#fff">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font-size:20px;letter-spacing:-.7px;font-weight:bold;color:#fff"><span style="display:inline-block;padding:7px 8px;border-radius:9px;background:#9ce7d6;color:#103332;font:bold 15px Arial">LA</span>&nbsp; Lazy Apply</td><td align="right" style="font:13px Arial;color:#bee8df">Reminder</td></tr></table></td></tr>
<tr><td class="inner" style="padding:34px 36px 32px;overflow-wrap:anywhere">
<div style="color:#086e66;font:bold 12px Arial;letter-spacing:1.4px;text-transform:uppercase">${status[kind]}</div>
<h1 style="margin:12px 0 22px;font:bold 32px/1.14 Arial;letter-spacing:-1px;color:#102b2b">${esc(d.subject)}</h1>
<p style="font:16px/1.6 Arial;margin:0 0 8px;color:#364849">${esc(greeting)}</p>
<p style="font:16px/1.6 Arial;margin:0 0 24px;color:#364849">${esc(d.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#08766e" style="border-radius:9px;mso-padding-alt:15px 22px"><a href="${esc(d.url)}" style="display:inline-block;padding:15px 22px;font:bold 16px Arial;color:white;text-decoration:none">${esc(d.action)} &nbsp; →</a></td></tr></table>
<div style="margin-top:28px;background:#eff7f4;padding:16px 18px;border-radius:10px;color:#365953;font:14px/1.55 Arial">${esc(tip)}</div>
</td></tr></table>
<p style="font:12px/1.7 Arial;color:#596665;margin:18px 0 0">You received this reminder because you signed up for Lazy Apply.<br><a style="color:#365451" href="${origin}/dashboard">Dashboard</a> &nbsp; · &nbsp; <a style="color:#365451" href="${prefs}">Turn off reminders</a></p>
</td></tr></table></body></html>`
  };
}
