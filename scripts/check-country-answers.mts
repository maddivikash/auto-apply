import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Application } from "../src/lib/store";

delete process.env.TURSO_DATABASE_URL;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.chdir(mkdtempSync(join(tmpdir(), "lazy-country-")));
const { saveApplication, getApplication } = await import("../src/lib/store");
const { Settings } = await import("../src/lib/profile/types");
const { learnAnswers } = await import("../src/lib/apply/learn");
const { questionStates } = await import("../src/lib/apply/answers");
const settings = Settings.parse({});
const labels = [
  "Are you legally authorized to work in the country you reside?",
  "Will you now or in the future require Visa Sponsorship?",
  "Have you been employed by Okta in the past?",
  "If yes, please describe:",
  "Can you work on weekends?"
];
const questions = labels.map((label,i) => ({ id:String(i), label, options:["Yes","No"], required:true, type:"select" as const }));
function make(id:string, company:string, location:string) {
  return {id, userId:"demo", createdAt:new Date().toISOString(), status:"ready", job:{company, location},
    questions:questionStates(questions,settings,location,{},company)} as Application;
}
const source = make("source","Okta","Bengaluru, Karnataka, India");
source.questions.forEach((q,i) => Object.assign(q,{source:"user",answer:i ? "No":"Yes",needsHuman:false}));
const same = make("same","Other","Pune, India");
Object.assign(same.questions[4],{source:"user",answer:"Yes",needsHuman:false});
const submitted = make("submitted","Other","India");
submitted.status = "submitted";
for (const app of [same,submitted,make("different","Okta","Toronto, Canada"),make("ambiguous","Okta","India / Canada"),make("none","Okta","Remote")]) {
  await saveApplication(app);
}
const bank = await learnAnswers("demo",source,settings);
const answers = async (id:string) => (await getApplication("demo",id))!.questions.map(q=>q.answer);
assert.deepEqual(await answers("same"),["Yes","No",undefined,undefined,"Yes"]);
for (const id of ["different","ambiguous","none","submitted"]) assert.deepEqual(await answers(id),labels.map(()=>undefined));
const future = questionStates(questions,settings,"Hyderabad",bank,"Okta");
assert.deepEqual(future.map(q=>q.answer),["Yes","No","No",undefined,"No"]);
assert.equal(questionStates([{...questions[0],label:labels[0]+" Today?"}],settings,"India",bank,"Okta")[0].answer,undefined);
assert.equal(questionStates(questions,settings,"United States",bank,"Okta")[0].answer,undefined);
console.log("Active and future country-scoped reuse passed");

const { saveAnsweredApplication } = await import("../src/lib/store");
for (const [id, auto] of [["auto",true],["review",false],["legacy",undefined]] as const) {
  const target = make(id, "Other", "Mumbai, India");
  target.questions = target.questions.slice(0,2);
  target.autoAfterAnswers = auto;
  target.resumePdfUrl = "app://test";
  await saveAnsweredApplication(target);
  assert.equal(target.status,"ready");
}
await learnAnswers("demo",source,settings);
const automatic = await getApplication("demo","auto");
assert.equal(automatic?.status,"approved");
assert.ok(automatic?.approvedAt);
assert.equal(automatic.autoSubmitApproval,automatic.approvedAt);
assert.equal(automatic.autoAfterAnswers,undefined);
for (const id of ["review","legacy"]) assert.equal((await getApplication("demo",id))?.status,"ready");
const direct = make("direct","Other","India");
direct.autoAfterAnswers = true;
direct.questions = source.questions;
await saveAnsweredApplication(direct);
assert.equal(direct.status,"ready");
direct.resumePdfUrl = "app://test";
await saveAnsweredApplication(direct);
assert.equal(direct.status,"approved");
assert.ok(direct.autoSubmitApproval);
console.log("Auto apply resumes after direct and shared answers, preserving manual review");
