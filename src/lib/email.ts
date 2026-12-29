import { applicationMail, requestMail, rewardMail, testMail } from "./application-mail";
import { Resend } from "resend";
import type { Application } from "./store";

// Default sender is on the product domain; it delivers to anyone once lazyapply.online is verified in Resend.
const FROM = process.env.RESEND_FROM || "Lazy Apply <hello@lazyapply.online>";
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
  const { subject, html } = applicationMail("ready", app);
  await send(to, subject, html, [{ filename: fileName, content: pdf }]);
}
export async function emailNotPossible(to: string, app: Application, reason: string) {
  const { subject, html } = applicationMail("unsupported", app, reason);
  await send(to, subject, html);
}
export async function emailFormFilled(to: string, app: Application) {
  const { subject, html } = applicationMail("filled", app);
  await send(to, subject, html);
}
export async function emailCodeRequired(to: string, app: Application) {
  const { subject, html } = applicationMail("code", app);
  await send(to, subject, html);
}
export async function emailSubmitted(to: string, app: Application) {
  const { subject, html } = applicationMail("submitted", app);
  await send(to, subject, html);
}
export async function emailSprintRequest(to: string, r: Record<string, string>) {
  const { subject, html } = requestMail(r);
  await send(to, subject, html);
}

/** Admin check: one message to `to`, returning Resend's answer so a bad key or unverified domain is visible. */
export async function sendTestEmail(to: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!process.env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY is not set on this deployment." };
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({ from: FROM, to, ...testMail(FROM) });
  if (error) return { ok: false, error: `${error.name}: ${error.message}` };
  return { ok: true, id: data?.id ?? "sent" };
}

/** Sent to the inviter when their friend qualifies for the referral reward. */
export async function emailReferralReward(to: string, referred: string) {
  if (!process.env.RESEND_API_KEY || !to) throw new Error("Referral email is not configured");
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: "Lazy Apply <reminder@lazyapply.online>", to, ...rewardMail()
  }, { idempotencyKey: `referral/${referred}` });
  if (result.error) throw new Error(result.error.message);
}
