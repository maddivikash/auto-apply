import { clerkClient } from "@clerk/nextjs/server";
import { emailReferralReward } from "@/lib/email";
import { eligibleReferral, parseReferralCookie, referralEmailKeys } from "@/lib/referral";
import { registerSignup, signupMarker, backend } from "@/lib/docs";
import { cookies } from "next/headers";
import { SubmissionMode } from "@/components/submission-mode";
import { applicationBalance } from "@/lib/docs";
import { FREE_APPLICATIONS } from "@/lib/plans";
import { accountPlans } from "@/lib/billing";
import { ResumeWelcome } from "@/components/resume-welcome";
import { OpenResumeUpload } from "@/components/open-resume-upload";
import { RunnerPrompt } from "@/components/runner-prompt";
import { waitState } from "@/lib/runner-wait";
import { runnerSeen } from "@/lib/runner-link";
import { getDoc } from "@/lib/docs";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { Bell, CheckCircle2, FileText, Gift, LayoutList, LayoutTemplate, ListChecks, Plug, Search, UserRound } from "lucide-react";
import { userId } from "@/lib/auth";
import { getProfile, getSettings, listNotifications } from "@/lib/store";

import { PlanOffer, PlanBadge } from "@/components/plan-offer";

import { RunnerNavLink } from "@/components/runner-nav-link";
import { NavLink } from "@/components/nav-link";
import { Brand } from "@/components/brand";
import { HideOn } from "@/components/hide-on";
import { ClerkShell } from "@/components/clerk-shell";
import { after } from "next/server";
import { scrubSamplePhone } from "@/lib/scrub-sample-phone";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const uid = await userId();
  if (!uid) redirect("/sign-in");
  const referral = parseReferralCookie((await cookies()).get("lazyapply_referral")?.value || "");
  // Remember ordinary signups too. Returning with a fresh Clerk ID is not a new referral.
  const identityClient = backend() === "turso" ? await clerkClient() : null;
  if (identityClient) after(async () => {
    try {
      if (await getDoc(signupMarker(uid))) return;
      const user = await identityClient.users.getUser(uid);
      if (!user || user.id !== uid) return;
      const verified = user.emailAddresses.filter(e => e.verification?.status === "verified");
      if (!verified.some(e => e.id === user.primaryEmailAddressId)) return;
      const emails = verified.map(e => e.emailAddress);
      if (!referral || !eligibleReferral(referral.referrer, referral.visited, { id: uid, createdAt: user.createdAt, verified: true })) {
        await registerSignup(uid, emails);
        return;
      }
      const owner = await identityClient.users.getUser(referral.referrer);
      const addresses = owner.emailAddresses.filter(e => e.verification?.status === "verified");
      const email = addresses.find(e => e.id === owner.primaryEmailAddressId)?.emailAddress;
      const ownKeys = new Set(referralEmailKeys(addresses.map(e => e.emailAddress)));
      const self = referralEmailKeys(emails).some(k => ownKeys.has(k));
      const granted = await registerSignup(uid, emails, self ? undefined : owner.id);
      if (granted && email) await emailReferralReward(email, uid);
    } catch (error) { console.error("Referral registration failed", error); }
  });
  // Removes the old sample number from the account if it is still there; runs after the response, once.
  after(() => scrubSamplePhone(uid).catch((e) => console.error("phone scrub failed", e)));
  const preview = process.env.NODE_ENV !== "production" && !!process.env.DEV_FAKE_USER;
  const account = preview ? <span className="h-7 w-7 rounded-full bg-surface-2" /> : <UserButton appearance={{ elements: { avatarBox: "h-7 w-7" } }} />;
  const balance = await applicationBalance(uid);
  const remaining = Math.max(0, balance.cap - balance.used);
  const pro = balance.cap > FREE_APPLICATIONS && remaining > 0;
  const brand = <div className="flex items-center gap-2">
    <Link href="/dashboard"><Brand /></Link>
    <PlanBadge pro={pro} />
  </div>;
  return (
    <ClerkShell>
    <SubmissionMode initial={(await cookies()).get("submissionMode")?.value !== "review"}>
    <div className="relative flex min-h-screen bg-bg animate-[fade-in_0.35s_ease-out_both]">
      <Suspense fallback={null}><RunnerGate uid={uid} /></Suspense>
      <PlanOffer plans={accountPlans(uid)} />
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col border-r border-line bg-bg px-4 py-5 md:flex">
        {brand}
        <nav className="mt-7 flex flex-col gap-0.5">
          <NavLink href="/dashboard" icon={<LayoutList size={16} />}>Applications</NavLink>
          <NavLink href="/discover" icon={<Search size={16} />}>Browse jobs</NavLink>
          <NavLink href="/applied" icon={<CheckCircle2 size={16} />}>Applied</NavLink>
          <NavLink href="/templates" icon={<LayoutTemplate size={16} />}>Templates</NavLink>
          <Suspense fallback={<NavLink href="/notifications" icon={<Bell size={16} />}>Notifications</NavLink>}><NotificationsLink uid={uid} /></Suspense>
          <div className="eyebrow mt-6 px-2.5 pb-1.5 !text-faint">About you</div>
          <Suspense fallback={<NavLink href="/profile" icon={<UserRound size={16} />}>Profile</NavLink>}><ProfileLink uid={uid} /></Suspense>
          <NavLink href="/profile/resume" icon={<FileText size={16} />} isNew>Resume</NavLink>
          <NavLink href="/answers" icon={<ListChecks size={16} />}>Answers</NavLink>
          <RunnerNavLink />
          <NavLink href="/connect" icon={<Plug size={16} />}>Connect</NavLink>
          <div className="mb-1 ml-6 grid grid-cols-2 gap-1" aria-label="AI setup shortcuts">
            {[
              { id: "claude", label: "Claude", icon: "claude" },
              { id: "codex", label: "Codex", icon: "openai" },
              { id: "chatgpt", label: "ChatGPT", icon: "openai" },
              { id: "cursor", label: "Cursor", icon: "cursor" },
            ].map(({ id, label, icon }) => (
              <Link key={id} href={`/connect?assistant=${id}#assistant-${id}`} aria-label={`${label} setup guide`} className="flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[11.5px] text-muted transition-colors hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Image src={`/connect-icons/${icon}.svg`} alt="" width={15} height={15} />
                <span>{label}</span>
              </Link>
            ))}
          </div>
          <NavLink href="/refer" icon={<Gift size={16} />}>Refer a friend</NavLink>
        </nav>
        <div className="mt-auto px-2 pb-3 text-[12px] text-muted"><span className="font-semibold text-fg">{remaining}</span> applications left <span className="text-faint">· {balance.used} used</span></div>
        <div className="relative rounded-[var(--radius-ctl)] text-[13px] text-muted hover:bg-surface focus-within:ring-2 focus-within:ring-accent [&_button]:!flex [&_button]:!w-full [&_button]:!justify-start [&_button]:!rounded-lg [&_button]:!p-2 [&>div]:!w-full [&_.cl-userButtonBox]:!w-full">
          {account}<span className="pointer-events-none absolute left-12 top-1/2 -translate-y-1/2">Account</span>
        </div>
      </aside>
      <div className="relative min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex flex-wrap gap-2 items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur md:hidden">
          {brand}
          <nav className="flex flex-wrap items-center gap-4 text-[13px]"><span className="text-muted">{remaining} left</span><Link href="/notifications" className="text-muted">Alerts<Suspense fallback={null}><UnreadCount uid={uid} /></Suspense></Link><Link href="/profile" className="text-muted">Profile</Link><Link href="/profile/resume" className="text-muted">Resume <span className="text-accent">New</span></Link><Link href="/answers" className="text-muted">Answers</Link><Link href="/refer" className="text-muted">Refer</Link>{account}</nav>
        </header>
        <Suspense fallback={null}><ResumeBanner uid={uid} /></Suspense>
        <main className="relative mx-auto max-w-[1280px] px-5 py-8 md:px-8 md:py-10">{children}</main>
      </div>
    </div>
    </SubmissionMode>
    </ClerkShell>
  );
}

// The shell above renders at once; these read the database and stream in when ready.
async function NotificationsLink({ uid }: { uid: string }) {
  const unread = (await listNotifications(uid)).filter((n) => !n.read).length;
  return <NavLink href="/notifications" icon={<Bell size={16} />} badge={unread || undefined}>Notifications</NavLink>;
}
async function UnreadCount({ uid }: { uid: string }) {
  const unread = (await listNotifications(uid)).filter((n) => !n.read).length;
  return unread ? <> ({unread})</> : null;
}
async function ProfileLink({ uid }: { uid: string }) {
  return <NavLink href="/profile" icon={<UserRound size={16} />} warn={!(await getProfile(uid))}>Profile</NavLink>;
}
async function ResumeBanner({ uid }: { uid: string }) {
  if (await getProfile(uid)) return null;
  return (
    <>
    <ResumeWelcome uid={uid} />
    <HideOn path="/profile"><HideOn path="/profile/resume">
      <div className="relative mx-auto mt-6 max-w-[1280px] px-5 md:px-8">
        <div className="panel flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
            <div><div className="text-[14px] font-medium">Start with your resume</div><p className="mt-0.5 text-[13px] text-muted">Upload the PDF you already have. It becomes your profile, and every tailored resume after that is written only from what it contains.</p></div>
          </div>
          <OpenResumeUpload className="btn-primary h-9 shrink-0" />
        </div>
      </div>
    </HideOn></HideOn>
    </>
  );
}

async function RunnerGate({ uid }: { uid: string }) {
  const { waiting, preparing, now } = await waitState(uid);
  const upcoming = waiting.filter(w => w.due > now).map(w => w.due - now);
  const next = upcoming.length ? Math.min(...upcoming) : null;
  const [seen, dismissed, settings] = waiting.length ? await Promise.all([
    runnerSeen(uid), getDoc(`users/${uid}/runner-prompt.json`), getSettings(uid)
  ]) : [null, null, null];
  const offline = !seen || now - seen.at >= 180000;
  const prompt = !dismissed && waiting.some(w => w.due <= now || (offline && w.status !== "filling"));
  return <RunnerPrompt uid={uid} prompt={prompt} connected={!!settings?.runnerToken} next={next} preparing={preparing} />;
}
