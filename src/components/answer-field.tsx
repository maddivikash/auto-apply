"use client";
import { useState, useTransition } from "react";
import { realEmail, sampleEmail } from "@/lib/onboarding";
import { useRouter } from "next/navigation";
import { correctApplicationEmail } from "@/app/actions";

export function FixEmail({ id, sample, suggested }: { id: string; sample: string; suggested: string }) {
  const [email, setEmail] = useState(suggested);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  return <form onSubmit={event => {
    event.preventDefault();
    if (busy || !realEmail(email)) return;
    start(async () => {
      try {
        const result = await correctApplicationEmail(id, email);
        if (!result.ok) setError(result.error);
        else router.refresh();
      } catch { setError("Could not finish updating your applications. Please retry."); }
    });
  }}>
    <p className="font-semibold">Replace the sample email to continue</p>
    <p className="break-words">{sample} is a sample address. Saving here updates Profile, Answers and pending applications. Review your name, phone and links before applying.</p>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input aria-label="Application email" type="email" autoComplete="email" placeholder="Your application email" required
        className="field min-w-0 text-fg sm:!w-80" value={email} disabled={busy}
        onChange={e => { setEmail(e.target.value); setError(""); }} />
      <button className="btn-primary" disabled={busy || !realEmail(email)}>{busy ? "Updating applications…" : "Save and continue"}</button>
    </div>
    {error ? <p role="alert" className="mt-2 text-danger">{error}</p> : email && !realEmail(email) && <EmailHint value={email} />}
  </form>;
}

export function EmailHint({ value }: { value: string }) {
  return <span role="status" className="mt-1 block text-xs text-danger">
    {sampleEmail(value) ? "This is a sample address. Replace it with an email you check so applications can continue." : "Enter a valid email for job applications."}
  </span>;
}

/**
 * One standing answer. Fields almost every form asks for are marked Required, and while empty they
 * carry a red outline so a gap is visible at a glance; it clears as soon as something is typed.
 */
export function AnswerField({ name, label, defaultValue, placeholder, essential, className = "" }: { name: string; label: string; defaultValue: string; placeholder?: string; essential?: boolean; className?: string }) {
  const [value, setValue] = useState(defaultValue);
  const email = name === "email";
  const missing = essential && (email ? !realEmail(value) : !value.trim());
  return (
    <label className={`text-[13px] ${className}`} htmlFor={`answer-${name}`}>
      <span className="flex items-center justify-between gap-2">
        <span className={missing ? "text-danger" : "text-muted"}>{label}</span>
        {essential && <span className={`rounded-full px-1.5 py-[1px] text-[10.5px] font-medium ${missing ? "bg-danger-soft text-danger" : "bg-go-soft text-go"}`}>{missing ? "Required" : "✓ Required"}</span>}
      </span>
      <input type={email ? "email" : "text"} id={`answer-${name}`} name={name} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-invalid={missing || undefined} data-missing={missing || undefined}
        className={`field mt-1.5 ${missing ? "!border-danger bg-danger-soft/40 focus:!ring-danger/15" : ""}`} />
      {missing && email ? <EmailHint value={value} /> : missing && <span className="mt-1 block text-[11.5px] text-danger">Most forms ask this. Fill it once and it is never asked again.</span>}
    </label>
  );
}

/** "3 answers most forms ask for are empty" with a button that jumps to the first one. */
export function MissingSummary({ labels }: { labels: string[] }) {
  if (!labels.length) return null;
  const jump = () => {
    const el = document.querySelector<HTMLInputElement>('[data-missing="true"]');
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el?.focus({ preventScroll: true }), 400);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-danger-soft px-4 py-3 text-[13.5px]">
      <p><span className="font-medium text-danger">{labels.length} answer{labels.length > 1 ? "s" : ""} {labels.length > 1 ? "need" : "needs"} attention</span><span className="text-muted">, marked in red below: {labels.join(", ")}.</span></p>
      <button type="button" onClick={jump} className="btn-ghost h-8 text-[12.5px]">Fill the first one</button>
    </div>
  );
}
