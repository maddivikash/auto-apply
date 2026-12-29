import { ReferralLink } from "@/components/referral-link";
import { PageHeader } from "@/components/page-header";
import { requireUserId } from "@/lib/auth";
import { applicationBalance, shortReferralCode, backend } from "@/lib/docs";
import { inviteCode } from "@/lib/referral";

export default async function ReferPage() {
  const uid = await requireUserId();
  const [code, balance] = await Promise.all([
    backend() === "turso" ? shortReferralCode(uid) : inviteCode(uid),
    applicationBalance(uid),
  ]);
  const remaining = Math.max(0, balance.cap - balance.used);
  return <div className="space-y-6">
    <PageHeader title="Refer a friend" description="Share Lazy Apply and earn 10 additional applications for every eligible signup." />
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
      <div className="space-y-6">
        {code ? <ReferralLink url={`https://lazyapply.online/invite/${code}`} /> : <p className="panel p-5 text-sm text-muted">Your invite link is temporarily unavailable. Please try again later.</p>}
        <div className="panel p-5 text-sm leading-relaxed text-muted">
          <p className="font-medium text-fg">How it works</p>
          <ol className="mt-3 list-decimal space-y-2 pl-5">
            <li>Copy your personal invite link and share it with a friend.</li>
            <li>Your friend opens the link, creates a new account, and verifies their email.</li>
            <li>You earn 10 applications for a first-time signup. Deleting and recreating an account does not earn another reward.</li>
          </ol>
          <p className="mt-3">Your friend should complete sign-up in the same browser where they opened your link.</p>
        </div>
      </div>
      <section className="panel p-5" aria-labelledby="referral-balance">
        <h2 id="referral-balance" className="text-base font-semibold">Your applications</h2>
        <p className="mt-4 text-4xl font-semibold tracking-tight">{remaining}</p>
        <p className="mt-1 text-sm text-muted">applications available</p>
        <div className="mt-5 space-y-3 border-t border-line pt-4 text-sm">
          <div className="flex justify-between gap-4"><span className="text-muted">Total credits</span><span className="font-medium">{balance.cap}</span></div>
          <div className="flex justify-between gap-4"><span className="text-muted">Submitted using credits</span><span className="font-medium">{balance.used}</span></div>
          <div className="flex justify-between gap-4"><span className="text-muted">Friends referred</span><span className="font-medium">{balance.referralCredits / 10}</span></div>
          <div className="flex justify-between gap-4"><span className="text-muted">Referral credits earned</span><span className="font-medium">+{balance.referralCredits}</span></div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted">Every account starts with 3 free applications. Your balance includes any purchased and referral credits. Direct MCP applications don’t use these credits.</p>
      </section>
    </div>
  </div>;
}
