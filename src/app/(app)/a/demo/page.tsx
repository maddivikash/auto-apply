import Link from "next/link";
import { requireUserId } from "@/lib/auth";

const examples = new Map([
  ["answers",["answers","3 answers needed","This is where you would answer the employer’s required questions."]],
  ["review",["review","Review your resume","This is where you would check the tailored resume before approving it."]],
  ["submit",["submit","Ready to submit","This is where you would review the completed form and decide whether to submit it."]],
  ["code",["top-code","Verification requested","A real application would ask for the employer’s verification code here. No code is needed for this example."]],
  ["failed",["failed","Submission unconfirmed","Check the employer’s portal before retrying an application."]]
]);
export default async function Sample({searchParams}:{searchParams:Promise<{sample?:string}>}){
  await requireUserId();
  const [id,title,body]=examples.get((await searchParams).sample??"")??["demo","Example application","Your reminder link is working."];
  return <section id={id} className="panel-pad mx-auto max-w-xl space-y-4">
    <p className="eyebrow text-accent">Test email · Read only</p>
    <h1 className="text-2xl font-medium">Product Engineer at Northstar</h1>
    <h2 className="text-lg font-medium">{title}</h2>
    <p>{body}</p>
    <p className="text-sm text-muted">This is a sample. No application was created or submitted.</p>
    <Link className="btn-ghost" href="/dashboard">My applications</Link>
  </section>;
}
