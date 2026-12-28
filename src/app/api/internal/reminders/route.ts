import { clerkClient } from "@clerk/nextjs/server";
import { Resend } from "resend";
import { INTERNAL_EMAILS } from "@/lib/admin";
import { automationPaused, backend, getDoc, putDoc, reminderStart, reserveReminder, scanDocs } from "@/lib/docs";
import { getSettings, listApplications } from "@/lib/store";
import { choose, eligible, render } from "@/lib/reminders";

export const maxDuration = 60;

async function candidate(uid: string, joined: number, now: number) {
  const root = "users/" + uid + "/";
  const docs = await scanDocs(root, ["disabled","at","key","title","status"]);
  const find = (name: string) => docs.find(d => d.path === root + name + ".json");
  if (find("reminder-preferences")?.fields.disabled === "1" ||
      docs.some(d => d.path.startsWith(root+"notifications/") && d.fields.title?.startsWith("Notification email not delivered"))) return;
  const history = new Map<string,number>();
  for (const d of docs) {
    if (d.path.startsWith(root+"reminders/") && d.fields.key) {
      if (d.fields.status !== "sent") return;
      history.set(d.fields.key, Date.parse(d.updatedAt));
    }
  }
  const profile = find("profile");
  const apps = await listApplications(uid);
  if (apps.length && (!profile || await automationPaused(uid))) return;
  const settings = await getSettings(uid);
  const draft = choose(now,joined,profile ? Date.parse(profile.updatedAt) : null,apps,
    Number(find("runner-seen")?.fields.at || 0),settings?.email || "",history);
  if (draft) return { draft, notify:settings?.notifyEmail?.trim().toLowerCase() };
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) return new Response(null,{status:401});
  if (process.env.REMINDERS_ENABLED !== "true" || process.env.VERCEL_ENV !== "production")
    return Response.json({disabled:true});
  if (backend() !== "turso" || !process.env.RESEND_API_KEY) return Response.json({configured:false},{status:503});
  const start = await reminderStart(Date.now());
  const excluded = new Set(await getDoc<string[]>("admin/excluded-test-accounts.json") ?? []);
  const clerk = await clerkClient();
  const resend = new Resend(process.env.RESEND_API_KEY);
  let sent = 0, errors = 0;
  for (let offset = 0; ; offset += 100) {
    const {data} = await clerk.users.getUserList({limit:100,offset,orderBy:"-created_at"});
    for (const user of data) {
      const uid = user.id;
      const now = Date.now();
      if (!eligible(user.createdAt,start,now) || user.banned || user.locked || excluded.has(uid) ||
          user.emailAddresses.some(e => INTERNAL_EMAILS.has(e.emailAddress.toLowerCase()))) continue;
      try {
        const item = await candidate(uid,user.createdAt,now);
        if (!item) continue;
        const {draft,notify} = item;
        const address = user.emailAddresses.find(e => notify ? e.emailAddress.toLowerCase() === notify : e.id === user.primaryEmailAddressId);
        if (address?.verification?.status !== "verified") continue;
        if (!await reserveReminder(uid,draft.key,now,Date.now())) continue;
        const result = await resend.emails.send({...render(draft,user.firstName || ""),to:address.emailAddress},
          {idempotencyKey:"reminder/" + uid + "/" + draft.key});
        await putDoc(`users/${uid}/reminders/${draft.key}.json`, {key:draft.key,status:result.data?.id ? "sent" : "failed",
          providerId:result.data?.id,error:result.error?.name});
        if (result.data?.id) sent++; else errors++;
        await new Promise(resolve => setTimeout(resolve,550));
      } catch { errors++; }
    }
    if (data.length < 100 || data.at(-1)!.createdAt <= start) break;
  }
  return Response.json({sent,errors},{status:errors ? 500 : 200});
}
