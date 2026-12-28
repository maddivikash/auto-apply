import Link from "next/link";
import { FileUp } from "lucide-react";
import { requireUserId } from "@/lib/auth";
import { DeleteAccount } from "@/components/delete-account";
import { EraseProfile } from "@/components/erase-profile";
import { hasResume } from "@/lib/profile/erase";
import { getProfile, listApplications } from "@/lib/store";
import { ResumeImport } from "@/components/resume-import";
import { ProfileEditor } from "@/components/profile-editor";
import { SubmitButton } from "@/components/submit-button";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ erased?: string; error?: string; saved?: string; imported?: string; mode?: string; welcome?: string; need?: string; missing?: string }> }) {
  const uid = await requireUserId();
  const { erased, error, saved, imported, mode, welcome, need, missing } = await searchParams;
  const [profile, apps] = await Promise.all([getProfile(uid), listApplications(uid)]);
  const items = apps.filter(hasResume).map(a => ({
    id: a.id, label: [a.job?.company, a.job?.title || a.url, a.createdAt.slice(0, 10)].filter(Boolean).join(" · ")
  }));
  const errorText = error === "file" ? "Choose a file first." : error === "empty" ? "That file had no readable text. Try a text-based PDF." : error ? decodeURIComponent(error) : null;
  return (
    <div className="space-y-8">
      <PageHeader actions={<Link href="/profile/resume" className="btn-ghost h-9">Edit my resume</Link>} title={!profile ? (welcome ? "Welcome. Start with your resume." : "Start with your resume.") : "Profile"} description="The only source of facts for every tailored resume. Nothing that is not here can appear in an application. Upload one or several resumes to build it, then edit anything." />
      {need === "resume" && !profile && <p className="rounded-[var(--radius-ctl)] bg-accent-soft px-4 py-3 text-[13.5px]">Upload your resume first. Every application is written from it, so there is nothing to prepare until your profile exists.</p>}
      {erased && <p role="status" className="text-sm text-go">Selected data deleted.</p>}
      <section id="import" className={`panel-pad ${!profile ? "border-dashed" : ""}`}>
        <ResumeImport reviewAfterSave={!!profile} className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <label className="flex flex-1 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface-2/60 px-3 py-2 text-[13.5px] text-muted hover:border-line-strong">
              <FileUp size={16} className="shrink-0 text-faint" />
              <input type="file" name="resume" accept=".pdf,.txt,.md" multiple required aria-label="Resume files, up to four" className="flex-1 text-fg file:mr-3 file:rounded-md file:border-0 file:bg-surface file:px-2.5 file:py-1 file:text-[12.5px] file:font-medium file:text-fg" />
            </label>
            <SubmitButton pending="Reading, about a minute per file">{profile ? "Import" : "Save profile and continue"}</SubmitButton>
          </div>
          {profile && (
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
              <legend className="sr-only">How to apply the import</legend>
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="merge" defaultChecked className="accent-[var(--fg)]" />Add to my profile <span className="text-muted">(keeps everything, adds new facts)</span></label>
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="replace" className="accent-[var(--fg)]" />Replace my profile</label>
            </fieldset>
          )}
        </ResumeImport>
        <p className="mt-2.5 text-[12.5px] text-muted">PDF or plain text, up to four files totaling 5 MB. Several versions of your resume are combined into one profile with every bullet, project and skill from all of them, nothing twice. Tailoring then picks from the full set.</p>
        {errorText && <p className="mt-2 text-[13px] text-danger">{errorText}</p>}
        {imported && <p className="mt-2 text-[13px] text-go">{Number(imported) > 1 ? `${imported} resumes combined` : "Profile built"}{mode === "merge" && profile ? " and added to your profile" : ""}. Check every section below, then save.</p>}
        {saved && (missing ? <p className="mt-2 text-[13px] text-signal">Saved. Add your {missing} to continue.</p> : <p className="mt-2 text-[13px] text-go">Saved.</p>)}
      </section>
      {profile && !profile.gender && <p className="rounded-[var(--radius-ctl)] bg-signal-soft px-4 py-3 text-[13.5px] text-signal">Gender is missing. Forms ask it as a voluntary question; pick a value or &quot;Prefer not to say&quot; under Contact, then save.</p>}
      {profile ? <ProfileEditor key={JSON.stringify(profile)} initial={profile} /> : <section className="panel px-6 py-16 text-center text-[13.5px] text-muted">No profile yet. Upload a resume above and every section appears here for editing.</section>}
      <EraseProfile items={items} hasProfile={!!profile} />
      <DeleteAccount uid={uid} />
    </div>
  );
}
