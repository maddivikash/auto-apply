import { ReferralLink } from "@/components/referral-link";
import { PageHeader } from "@/components/page-header";
import { requireUserId } from "@/lib/auth";
import { inviteCode } from "@/lib/referral";

export default async function ReferPage() {
  const uid = await requireUserId();
  const code = inviteCode(uid);
  return <div className="max-w-2xl space-y-6">
    <PageHeader title="Refer a friend" description="Share Lazy Apply and earn 10 additional applications." />
    {code ? <ReferralLink url={`https://lazyapply.online/invite/${code}`} /> : <p className="panel p-5 text-sm text-muted">Your invite link is temporarily unavailable. Please try again later.</p>}
    <div className="panel p-5 text-sm leading-relaxed text-muted">
      <p className="font-medium text-fg">How it works</p>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>Copy your personal invite link and share it with a friend.</li>
        <li>Your friend opens the link, creates a new account, and verifies their email.</li>
        <li>You receive 10 extra application credits. Each new account can be referred once.</li>
      </ol>
      <p className="mt-3">Your friend should complete sign-up in the same browser where they opened your link.</p>
    </div>
  </div>;
}
