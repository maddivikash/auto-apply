"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { countries } from "@/lib/jobs/countries";
import { SearchProgress } from "@/app/(app)/discover/loading";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Check, FileText, FolderOpen, BriefcaseBusiness, GraduationCap, ScanText, Save } from "lucide-react";

const steps = [
  { id: "upload", label: "Uploading your resume", icon: FileText },
  { id: "extract", label: "Extracting resume text", icon: ScanText },
  { id: "analyze", label: "Building your profile", icon: BriefcaseBusiness },
  { id: "save", label: "Saving your profile", icon: Save },
];
const topics = [
  { label: "Extracting contact details", icon: ScanText },
  { label: "Analyzing work experience", icon: BriefcaseBusiness },
  { label: "Checking projects and skills", icon: FolderOpen },
  { label: "Reading education and qualifications", icon: GraduationCap },
];
type Progress = { stage: string; detail: string };

function ImportProgress({ stage, detail }: Progress) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (stage !== "analyze") return;
    const timer = setInterval(() => setTick(n => n + 1), 3200);
    return () => clearInterval(timer);
  }, [stage]);
  const active = steps.findIndex(s => s.id === stage);
  // The parser reads these sections together. Only server events advance the step indicator.
  const { label, icon: Icon } = stage === "analyze" ? topics[tick % topics.length] : steps[active];
  return (
    <section className="rounded-xl border border-line bg-surface-2/60 p-4">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-go-soft p-2 text-go"><Icon size={21} /></span>
        <div>
          <div className="text-xs text-muted">Step {active + 1} of {steps.length} · {stage === "analyze" ? "Profile analysis" : "Resume import"}</div>
          <div className="mt-1 text-sm font-semibold" role="status">{label}…</div>
        </div>
      </div>
      <div className="my-4 flex gap-1.5" aria-hidden>
        {steps.map((step, i) => <span key={step.id} className={`h-1.5 flex-1 rounded-full ${i < active ? "bg-go" : i === active ? "bg-accent motion-safe:animate-pulse" : "bg-line-strong"}`} />)}
      </div>
      {detail ? <p className="flex items-center gap-2 text-sm text-go"><Check size={15} />{detail}</p> :
        <p className="text-xs leading-5 text-muted">{tick >= 5 ? "Still analyzing your resume. Larger files can take a minute. Keep this page open." : "Keep this page open. Your best matches will appear here."}</p>}
    </section>
  );
}

export function ResumeImport({ children, className, onBusy, onSaved, onReview, reviewAfterSave = false }: { onReview?: () => void; reviewAfterSave?: boolean; onSaved?: () => void; children: ReactNode; className: string; onBusy?: (busy: boolean) => void }) {
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress) return;
    const data = new FormData(event.currentTarget);
    const files = data.getAll("resume").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length || files.length > 4) return setError("Choose one to four nonempty files.");
    const tooLarge = "Choose files totaling 5 MB or less.";
    if (files.reduce((sum, f) => sum + f.size, 0) > 5 * 1024 * 1024) return setError(tooLarge);
    setError("");
    onBusy?.(true);
    setProgress({ stage: "upload", detail: "" });
    try {
      const response = await fetch("/api/profile/import", { method: "POST", body: data, headers: { "x-resume-import": "1" } });
      if (response.redirected || response.status === 401) throw new Error("Your session expired. Sign in again to upload.");
      if (response.status === 413) throw new Error("The upload exceeds the server limit. Try a smaller PDF or plain text.");
      if (!response.ok || !response.body) throw new Error("Upload failed. Please try again.");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (pending + value).split("\n");
        pending = lines.pop()!;
        for (const line of lines) {
          const next: Progress = JSON.parse(line);
          if (next.stage === "error") throw new Error(next.detail);
          if (next.stage === "saved") {
            if (reviewAfterSave) { router.refresh(); }
            onSaved?.();
            onBusy?.(false);
            setProgress(next);
            return;
          }
          if (steps.some(step => step.id === next.stage)) setProgress(next);
        }
      }
      throw new Error("The connection ended early. Check your profile before retrying.");
    } catch (e) {
      setError(e instanceof Error && e.constructor === Error ? e.message : "Connection interrupted. Check your profile before retrying.");
      setProgress(undefined);
      onBusy?.(false);
    }
  }
  if (progress?.stage === "saved" && reviewAfterSave) return <div className="rounded-lg bg-go-soft p-4 text-sm text-go" role="status">Import saved. Open Application details to review your changes. <button type="button" className="ml-2 underline" onClick={() => setProgress(undefined)}>Import another resume</button></div>;
  if (progress?.stage === "saved") return (
    <CountryForm fromResume onReview={onReview} onBusy={onBusy} className="mt-5 grid gap-3">
      {!onSaved && <h2 className="text-xl font-semibold tracking-tight">Select your country to see relevant job matches</h2>}

      <div className="rounded-lg bg-go-soft px-4 py-3 text-sm text-go" role="status">
        <div className="flex items-center gap-2 font-semibold"><Check size={16} /> Profile saved</div>
        <p className="mt-1">{progress.detail}</p>
      </div>
      <label className="text-sm font-medium">Country
        <select required name="country" defaultValue="" className="field mt-2 h-11 w-full">
          <option disabled value="">Select a country</option>
          {countries.map(country => <option key={country} value={country}>{country}</option>)}
        </select>
      </label>
      <p className="text-xs leading-5 text-muted">We’ll look for jobs in your selected country.</p>
      <button type="submit" className="btn-primary">Show my top matches</button>
      <Link href="/profile" className="btn-quiet" onClick={() => onReview ? onReview() : router.refresh()}>Review profile instead</Link>
    </CountryForm>
  );
  return (
    <form className={className} onSubmit={submit} method="post" encType="multipart/form-data">
      <fieldset disabled={!!progress} className={progress ? "hidden" : "contents"}>{children}</fieldset>
      {progress && <ImportProgress {...progress} />}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </form>
  );
}

export function CountryForm({children, className, fromResume, onReview, onBusy}: {
  children: ReactNode; className: string; fromResume?: boolean; onReview?: () => void; onBusy?: (busy:boolean) => void
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState("");
  async function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const country = String(new FormData(event.currentTarget).get("country") || "").trim();
    if (!country) return setFailure("Choose a country to continue.");
    setFailure("");
    setLoading(true);
    onBusy?.(true);
    try {
      const response = await fetch("/api/profile/import", {
        method: "PATCH", headers: { "Content-Type":"application/json", "x-search-country":"1" },
        body: JSON.stringify({ country }), signal: AbortSignal.timeout(15000)
      });
      if (response.redirected || response.status === 401) {
        router.push("/sign-in?redirect_url=" + encodeURIComponent("/discover?location=" + encodeURIComponent(country)));
        return;
      }
      if (!response.ok || (await response.json()).country !== country) throw Error();
      const params = new URLSearchParams({location:country});
      if (fromResume) params.set("from","resume");
      onBusy?.(false);
      onReview?.();
      router.push("/discover?" + params);
    } catch {
      setFailure("We couldn’t save your country. Please try again.");
      setLoading(false);
      onBusy?.(false);
    }
  }
  return <>
    {loading && (fromResume ? <SearchProgress matching /> : <p role="status">Loading jobs…</p>)}
    <form onSubmit={choose} className={loading ? "hidden" : className}>
      {failure && <p role="alert" className="text-sm text-danger">{failure}</p>}
      {children}
    </form>
  </>;
}
