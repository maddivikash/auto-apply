import { esc, mailLayout } from "./mail-layout";
import type { Application } from "./store";

const base = (process.env.APP_URL || "https://lazyapply.online").replace(/\/$/, "");
const paragraph = (text: string) => `<p style="margin:12px 0 0;font:16px/1.55 Arial;color:#364849">${esc(text)}</p>`;

export function applicationMail(kind: "ready" | "unsupported" | "filled" | "code" | "submitted", app: Application, reason = "") {
  const { company, title, location } = app.job || { company:"the employer", title:"Job application", location:"" };
  const url = base + "/a/" + encodeURIComponent(app.id);
  const open = app.questions.filter(q => q.needsHuman);
  const role = app.job ? `<div style="background:#f5f6f3;border-left:4px solid #128679;padding:16px 18px;border-radius:8px;color:#102b2b;font:15px/1.6 Arial">
    <strong style="font-size:18px">${esc(title)}</strong><br>${esc([company,location].filter(Boolean).join(" · "))}</div>` : "";
  function make(status:string, heading:string, subject:string, message:string, action:string, extra="", tip="") {
    return {subject,html:mailLayout({title:heading,category:"Applications",status,preheader:subject+" · "+message,
      body:role+paragraph(message)+extra, action, url, tip})};
  }
  switch(kind) {
    case "submitted": {
      const date = new Date(app.submittedAt || "");
      const stamp = Number.isFinite(date.getTime()) ? paragraph("Submitted on " + date.toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"})+" (UTC)") : "";
      return make("✓ Submitted","Your application is in",`Application submitted to ${company} · ${title}`,
        `Your application was submitted to ${company}. You can review the resume and answers you used below.`,"View application",stamp,
        "Watch your inbox for a confirmation or next steps from the hiring team.");
    }
    case "filled": return make("Final review","Your form is ready to review",`Review your ${company} application before submitting`,
      "Your form is filled in. It hasn’t been submitted yet. Check your details and choose Submit application when you’re ready.","Review application",
      "",app.filledScreenshotUrl ? "A screenshot of the completed form is available on your application page." : "");
    case "code": return make("Verification needed","Enter your verification code",`Finish applying to ${company} with your Greenhouse code`,
      "Look for the eight-character code in a separate email from Greenhouse. Enter it on your application page so the runner can finish submitting.","Enter code","","Never send a verification code by email.");
    case "unsupported": return make("Job link","We couldn’t use this job link","Check your job link · Lazy Apply",
      reason || "We couldn’t read this posting.","View application",paragraph(app.url),"Try a direct link to a job on Greenhouse, Lever or Ashby.");
    case "ready": {
      const questions = open.length ? `<ol style="padding-left:22px;font:15px/1.6 Arial;color:#364849">${open.map(q=>`<li>${esc(q.label)}${q.required ? " (required)" : ""}${q.options?.length ? "<br>"+esc(q.options.join(" / ")) : ""}</li>`).join("")}</ol>` : "";
      return make("Resume ready","Your tailored resume is ready",`Resume ready for ${company} · ${title}`,
        "Your PDF is attached. "+(open.length ? "Review the questions below to continue." : "Review your resume and answers before applying."),
        open.length ? "Review questions" : "Review application", (app.jdSummary ? paragraph(app.jdSummary) : "")+questions,
        app.trims?.length ? "Adjusted to fit one page — "+app.trims.join(", ") : "");
    }
  }
}

export function rewardMail() {
  const subject = "Congratulations! You earned 10 free applications 🎉";
  return {subject,html:mailLayout({category:"Referrals",status:"Reward added",title:"You earned 10 free applications",preheader:subject,
    body:paragraph("A friend joined Lazy Apply through your invite. Your 10 extra applications are ready to use."),action:"View my balance",url:base+"/refer"})};
}

export function requestMail(r: Record<string,string>) {
  const subject = "Free trial request · " + (r.name || r.email);
  const rows = Object.entries(r).map(([k,v])=>`<tr><td style="padding:8px;color:#526967;vertical-align:top">${esc(k)}</td><td style="padding:8px">${esc(v)}</td></tr>`).join("");
  return {subject,html:mailLayout({category:"Admin",status:"Trial request",title:"New request for 3 applications",preheader:subject,
    body:`<table width="100%" style="font:15px/1.5 Arial;border-collapse:collapse">${rows}</table>`,action:"Reply by email",url:"mailto:"+encodeURIComponent(r.email).replace("%40","@")})};
}

export function testMail(sender:string) {
  const subject = "Lazy Apply email test";
  return {subject,html:mailLayout({category:"Admin",status:"Delivery test",title:"Your test email arrived",preheader:subject,
    body:paragraph("This test came from "+sender+"."),action:"Open dashboard",url:base+"/dashboard"})};
}
