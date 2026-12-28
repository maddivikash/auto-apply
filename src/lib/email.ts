import { Resend } from "resend";
import type { Application } from "./store";

// Default sender is on the product domain; it delivers to anyone once lazyapply.online is verified in Resend.
const FROM = process.env.RESEND_FROM || "Lazy Apply <hello@lazyapply.online>";
const APP_URL = process.env.APP_URL || "http://localhost:3000";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function wrap(title: string, body: string) {
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171A21;max-width:640px">
  <h2 style="margin:0 0 12px;font-weight:600">${esc(title)}</h2>${body}
  <p style="color:#6B7280;font-size:13px;margin-top:28px">Sent by Lazy Apply. Nothing is submitted until you press Submit in the app.</p></div>`;
}

/** Set by callers that know the user, so a failed send can be shown in the app instead of vanishing into a log. */
let onFailure: ((message: string) => Promise<void>) | null = null;
export function reportEmailFailuresTo(fn: ((message: string) => Promise<void>) | null) { onFailure = fn; }

async function send(to: string, subject: string, html: string, attachments?: { filename: string; content: Buffer }[]) {
  if (!process.env.RESEND_API_KEY || !to) { console.warn("email skipped:", subject); return; }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({ from: FROM, to, subject, html, attachments: attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) });
  if (error) {
    console.error(`Resend: ${error.message}`);
    const friendly = /only send testing emails to your own email address/i.test(error.message)
      ? `Email to ${to} was refused: the Resend account is in testing mode and only delivers to its owner's address. Set that address as your notification email on the Answers page, or verify a sending domain at resend.com/domains.`
      : `Email to ${to} could not be sent: ${error.message}`;
    await onFailure?.(friendly).catch(() => {});
  }
}

export async function emailResumeReady(to: string, app: Application, pdf: Buffer, fileName = "Resume.pdf") {
  const job = app.job!;
  const open = app.questions.filter((q) => q.needsHuman);
  const link = `${APP_URL}/a/${app.id}`;
  const body = `
  <p><b>${esc(job.company)}</b>, ${esc(job.title)}${job.location ? `, ${esc(job.location)}` : ""}<br><a href="${job.url}">${esc(job.url)}</a></p>
  <p>${esc(app.jdSummary || "")}</p>
  <p>The tailored resume is attached.${app.trims?.length ? ` To fit one page: ${esc(app.trims.join(", "))}.` : ""}</p>
  ${open.length ? `<p><b>${open.length} question${open.length > 1 ? "s" : ""} need you</b> (answer at <a href="${link}">${esc(link)}</a>):</p>
    <ol>${open.map((q) => `<li>${esc(q.label)}${q.required ? " *" : ""}${q.options?.length ? `<br><span style="color:#6B7280;font-size:13px">Options: ${esc(q.options.join(" / "))}</span>` : ""}</li>`).join("")}</ol>`
    : `<p><b>No open questions.</b> Everything on the form has a known answer.</p>`}
  <p style="margin-top:20px"><a href="${link}" style="background:#166534;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Review and approve</a></p>`;
  await send(to, `Resume ready: ${job.company}, ${job.title}`, wrap("Resume ready", body), [{ filename: fileName, content: pdf }]);
}
export async function emailNotPossible(to: string, app: Application, reason: string) {
  await send(to, `Lazy Apply can't apply to: ${app.url}`, wrap("This link is not supported", `<p>${esc(reason)}</p><p>Supported today: Greenhouse, Lever and Ashby job pages.</p>`));
}
export async function emailFormFilled(to: string, app: Application) {
  const job = app.job!; const link = `${APP_URL}/a/${app.id}`;
  await send(to, `Form filled, waiting for your Submit: ${job.company}`, wrap("Form filled, not submitted", `<p>The form for <b>${esc(job.company)}</b>, ${esc(job.title)} is filled in.${app.filledScreenshotUrl ? ` <a href="${link}">See the screenshot</a>.` : ""}</p><p>Check it, then press <b>Submit</b> in the app.</p><p><a href="${link}" style="background:#166534;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Open application</a></p>`));
}
export async function emailCodeRequired(to: string, app: Application) {
  const job = app.job!; const link = `${APP_URL}/a/${app.id}`;
  await send(to, `Action needed: enter the verification code for ${job.company}`, wrap("Greenhouse wants a verification code", `<p>To finish submitting to <b>${esc(job.company)}</b>, ${esc(job.title)}, Greenhouse has emailed you an 8-character security code (look for a message from Greenhouse or no-reply@greenhouse.io).</p><p>Type that code into the application page and the runner finishes the submit.</p><p><a href="${link}" style="background:#166534;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Enter the code</a></p>`));
}

export async function emailSubmitted(to: string, app: Application) {
  const job = app.job!;
  await send(to, `Submitted: ${job.company}, ${job.title}`, wrap("Application submitted", `<p><b>${esc(job.company)}</b>, ${esc(job.title)} was submitted.</p>`));
}

/** A sprint request from the public /sprint page, sent to the owner so nobody waits on a dashboard check. */
export async function emailSprintRequest(to: string, r: Record<string, string>) {
  const rows = Object.entries(r).map(([k, v]) => `<tr><td style="color:#6B7280;padding:4px 12px 4px 0;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("");
  await send(to, `Free trial request (3 applications): ${r.name || r.email}`, wrap("New free trial: 3 applications", `<table style="border-collapse:collapse">${rows}</table><p>Reply to them at <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>.</p>`));
}

/** Admin check: one message to `to`, returning Resend's answer so a bad key or unverified domain is visible. */
export async function sendTestEmail(to: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!process.env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY is not set on this deployment." };
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({ from: FROM, to, subject: "Lazy Apply test email", html: wrap("Emails are working", `<p>This test was sent from <b>${esc(FROM)}</b> by the live Lazy Apply deployment.</p>`) });
  if (error) return { ok: false, error: `${error.name}: ${error.message}` };
  return { ok: true, id: data?.id ?? "sent" };
}

/** Sent to the inviter when their friend qualifies for the referral reward. */
export async function emailReferralReward(to: string, referred: string) {
  if (!process.env.RESEND_API_KEY || !to) throw new Error("Referral email is not configured");
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: "Lazy Apply <reminder@lazyapply.online>", to, subject: "Congratulations! You earned 10 free applications 🎉",
    html: wrap("You earned 10 extra applications", `<div style="background:#f1f8f6;border-radius:16px;padding:24px"><p style="margin:0;color:#136b5d;font-size:32px;font-weight:700">+10 free applications</p><p>Congratulations! A friend joined Lazy Apply using your invite. Your credits are ready to use.</p><a style="display:inline-block;padding:12px 18px;background:#14695c;color:white;border-radius:9px;text-decoration:none" href="https://lazyapply.online/refer">View my balance</a></div>`)
  }, { idempotencyKey: `referral/${referred}` });
  if (result.error) throw new Error(result.error.message);
}
