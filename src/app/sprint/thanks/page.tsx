import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

/** Where the Stripe Payment Links send people after paying. */
export default function SprintThanks() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <Link href="/"><Brand /></Link>
      <h1 className="display mt-10 text-[40px]">Thank you.</h1>
      <p className="mt-4 text-[16px] leading-relaxed text-muted">Once Stripe confirms your payment, we’ll add 100 applications to the account you used at checkout. Refresh your dashboard to see your Pro badge.</p>
      <Link href="/dashboard" className="btn-primary btn-lg mt-10 self-start">Go to applications</Link>
      <p className="mt-8 text-[13px] text-faint">Questions or a change of plan: hello@lazyapply.online</p>
    </main>
  );
}
