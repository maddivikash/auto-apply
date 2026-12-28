import Link from "next/link";
import { requireUserId } from "@/lib/auth";
import { DeleteAccount } from "@/components/delete-account";
import { EraseProfile } from "@/components/erase-profile";
import { hasResume } from "@/lib/profile/erase";
import { getProfile, listApplications } from "@/lib/store";
import { ProfileEditor } from "@/components/profile-editor";
import { PageHeader } from "@/components/page-header";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ erased?: string; error?: string; saved?: string; imported?: string; mode?: string; welcome?: string; need?: string; missing?: string }> }) {
  const uid = await requireUserId();
  const { erased, error, saved, imported, mode, missing } = await searchParams;
  const [profile, apps] = await Promise.all([getProfile(uid), listApplications(uid)]);
  const items = apps.filter(hasResume).map(a => ({
    id: a.id, label: [a.job?.company, a.job?.title || a.url, a.createdAt.slice(0, 10)].filter(Boolean).join(" · ")
  }));
  const errorText = error === "file" ? "Choose a file first." : error === "empty" ? "That file had no readable text. Try a text-based PDF." : error ? decodeURIComponent(error) : null;
  return (
    <div className="space-y-8">
      <PageHeader title="Profile" description="Manage your contact information and account settings." />
      {erased && <p role="status" className="text-sm text-go">Selected data deleted.</p>}
        {errorText && <p className="mt-2 text-[13px] text-danger">{errorText}</p>}
        {imported && <p className="mt-2 text-[13px] text-go">{Number(imported) > 1 ? `${imported} resumes combined` : "Profile built"}{mode === "merge" && profile ? " and added to your profile" : ""}. Review your contact information below.</p>}
        {saved && (missing ? <p className="mt-2 text-[13px] text-signal">Saved. Add your {missing} to continue.</p> : <p className="mt-2 text-[13px] text-go">Saved.</p>)}
      {profile && !profile.gender && <p className="rounded-[var(--radius-ctl)] bg-signal-soft px-4 py-3 text-[13.5px] text-signal">Gender is missing. Forms ask it as a voluntary question; pick a value or &quot;Prefer not to say&quot; under Contact, then save.</p>}
      {profile ? <ProfileEditor contactOnly key={JSON.stringify(profile)} initial={profile} /> : <section id="import" className="panel p-6 text-sm text-muted">Your contact details will appear here after your first import. <Link href="/profile/resume" className="text-accent underline">Go to Resume</Link></section>}
      <EraseProfile items={items} hasProfile={!!profile} />
      <DeleteAccount uid={uid} />
    </div>
  );
}
