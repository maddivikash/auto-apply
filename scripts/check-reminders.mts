import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
import { DAY, eligible, choose, render } from "../src/lib/reminders";
import { reminderStart, reserveReminder, putDoc } from "../src/lib/docs";
import { GET } from "../src/app/api/internal/reminders/route";
import type { Application } from "../src/lib/store";

const now = Date.now(), old = now - 2*DAY;
const app = (status: Application["status"], extra = {}) => ({
  id:"abc", status, updatedAt:new Date(old).toISOString(), questions:[], job:{title:"Dev <test>",company:"Example"},
  resumePdfUrl:"sample", ...extra
} as unknown as Application);
const pick = (apps:Application[], seen=0, history=new Map<string,number>()) => choose(now,old,old,apps,seen,"",history);
assert(!eligible(old,old,now) && !eligible(old-1,old,now));
assert(eligible(now-DAY,old,now) && !eligible(now-DAY+1,old,now));
assert.equal(choose(now,old,null,[],0,"",new Map())?.key,"upload");
assert.equal(pick([])?.key,"first");
const answers = app("ready",{questions:[{needsHuman:true,required:true,label:"Notice period"}]});
assert(pick([answers])?.url.endsWith("/a/abc?focus=answers#answers"));
assert.equal(pick([app("ready")])?.key,"review-abc");
assert.equal(pick([app("filled")])?.key,"submit-abc");
assert(pick([app("code_required")])?.url.endsWith("#top-code"));
for (const status of ["approved","submit_requested","filling","code_required"] as const) {
  const waiting = app(status,{verificationCode:"private"});
  assert.equal(pick([waiting])?.action,"Set up runner");
  assert.equal(pick([waiting],old)?.action,"Restart runner");
  assert(!pick([waiting],now-1000));
  assert(!render(pick([waiting])!).html.includes("private"));
}
for (const status of ["submitted","queued","fetching","tailoring","rendering"] as const) assert(!pick([app(status)]));
assert.equal(pick([app("failed")])?.action,"Review and retry");
assert.equal(pick([app("unsupported")])?.key,"link");
assert(!pick([app("ready",{updatedAt:new Date(now-1000).toISOString()})]));
assert(!pick([answers],0,new Map([["answers-abc",old]])));
assert(!pick([answers],0,new Map([["first",now-1000]])));
const mail = render(pick([answers])!);
assert(mail.html.includes("&lt;test&gt;") && mail.from.includes("reminder@lazyapply.online"));

process.env.CRON_SECRET="test";
process.env.REMINDERS_ENABLED="false";
const url = "https://example.invalid";
assert.equal((await GET(new Request(url))).status,401);
assert.deepEqual(await (await GET(new Request(url,{headers:{authorization:"Bearer test"}}))).json(),{disabled:true});

// Exercise the actual Turso statements using an in-memory SQLite database.
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE docs(path TEXT PRIMARY KEY,body TEXT NOT NULL,updated_at TEXT NOT NULL)");
process.env.TURSO_DATABASE_URL=url;
process.env.TURSO_AUTH_TOKEN="test";
globalThis.fetch = async (_,init) => {
  const {requests} = JSON.parse(String(init?.body));
  return Response.json({results:requests.slice(0,-1).map(({stmt}:{stmt:{sql:string,args:{value:string}[]}}) => {
    const rows = db.prepare(stmt.sql).all(...stmt.args.map(a=>a.value));
    return {response:{result:{rows:rows.map((r:Record<string,unknown>)=>Object.values(r).map(value=>({type:"text",value})))}}};
  })});
};
assert.equal(await reminderStart(old),old);
assert.equal(await reminderStart(now),old);
assert(await reserveReminder("one","upload",now,now));
assert(!await reserveReminder("one","first",now+1,now+1));
assert(!await reserveReminder("one","upload",now+2*DAY,now+2*DAY));
assert(await reserveReminder("one","first",now+2*DAY,now+2*DAY));
await putDoc("users/two/reminder-preferences.json",{disabled:true});
assert(!await reserveReminder("two","upload",now+DAY,now+DAY));
await putDoc("users/three/profile.json",{});
assert(!await reserveReminder("three","upload",old,now));
console.log("Reminder checks passed");
