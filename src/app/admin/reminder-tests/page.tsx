import { notFound, redirect } from "next/navigation";
import { Resend } from "resend";
import { INTERNAL_EMAILS, isAdmin } from "@/lib/admin";
import { reminderSamples } from "@/lib/reminder-samples";
import { putDoc, getDoc } from "@/lib/docs";

async function sendTests(form:FormData) {
  "use server";
  if (!await isAdmin()) notFound();
  const to=String(form.get("recipient")||"").trim().toLowerCase();
  if (!INTERNAL_EMAILS.has(to) || !process.env.RESEND_API_KEY) notFound();
  const samples=reminderSamples().map(m=>({...m,to,subject:"[Test] "+m.subject}));
  const day=new Date().toISOString().slice(0,10);
  const result=await new Resend(process.env.RESEND_API_KEY).batch.send(samples,{idempotencyKey:"sample-reminders/"+day+"/"+to});
  if(result.error)redirect("/admin/reminder-tests?failed=1");
  await putDoc("admin/reminder-test-result.json",{count:result.data.data.length,to,at:new Date().toISOString()});
  redirect("/admin/reminder-tests");
}

export default async function Tests({searchParams}:{searchParams:Promise<{failed?:string}>}){
  if (!await isAdmin()) notFound();
  const last=await getDoc<{count:number;to:string;at:string}>("admin/reminder-test-result.json");
  return <main className="mx-auto max-w-xl space-y-5 p-8">
    <h1 className="text-xl font-semibold">Test reminder emails</h1>
    <p>Send all ten examples to one internal address. Application links use read-only sample data. One batch per address per UTC day.</p>
    <form action={sendTests} className="space-y-4">
      <label className="block">Internal recipient<select className="field" name="recipient" required defaultValue="">
        <option value="" disabled>Select an account</option>
        {[...INTERNAL_EMAILS].map(email=><option key={email}>{email}</option>)}
      </select></label>
      <button className="btn-primary">Send 10 test emails</button>
    </form>
    {(await searchParams).failed&&<p role="alert">Resend rejected this request. Check the provider log before retrying.</p>}
    {last&&<p>Last batch accepted by Resend · {last.count} emails to {last.to} · {last.at}</p>}
  </main>;
}
