import assert from "node:assert/strict";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Application } from "../src/lib/store";
import type { AnswerBank } from "../src/lib/apply/bank";

delete process.env.TURSO_DATABASE_URL;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.chdir(mkdtempSync(join(tmpdir(), "lazy-test-")));
const { putDoc, getDoc, eraseAccountData, putFile, backend } = await import("../src/lib/docs");
assert.equal(backend(), "fs");
const { requireAnswers } = await import("../src/lib/store");
const { recordAnswers, bankAnswer } = await import("../src/lib/apply/bank");
const { questionStates } = await import("../src/lib/apply/answers");
const { Settings } = await import("../src/lib/profile/types");
const labels = ["Are you currently authorized to work in the country outlined for this job (e.g. H-1B status)?", "Have you interviewed with Mixpanel in the past six months to a year?"];
const options = [["Unrestricted", "Renewal required"], ["No, not within the last year", "Yes, within six months"]];
const job = { company: "Mixpanel", location: "New York City, US (Hybrid)" };
const questions = questionStates(labels.map((label,i) => ({ id: String(i), label, options: options[i], required:true, type:"select" })), Settings.parse({}), job.location, {}, job.company);
assert.equal(questions.filter(q => q.needsHuman).length, 2);
const app = { id: "one", job, questions, status: "approved", autoSubmitApproval: "test" } as Application;
assert(requireAnswers(app));
assert.equal(app.status,"ready");
assert.equal(app.autoSubmitApproval,undefined);
const bank: AnswerBank = {};
for (const q of questions) Object.assign(q,{ source:"user",answer:q.options![0], needsHuman:false });
assert(recordAnswers(bank, app));
for (const q of questions) {
  assert.equal(bankAnswer(bank,q,"Mixpanel","Seattle"),q.answer);
  assert.equal(bankAnswer(bank,q,"Other","Seattle"),q === questions[0] ? q.answer : undefined);
  assert.equal(bankAnswer(bank,{...q,options:["Other"]},"Mixpanel","Seattle"),undefined);
}
assert.equal(bankAnswer(bank,questions[0],"Mixpanel","London"),undefined);
for (const e of Object.values(bank)) e.updatedAt = "2000-01-01";
assert.equal(bankAnswer(bank,questions[1],"Mixpanel","Seattle"),undefined);

for (const uid of ["user1","user10"]) {
  await putDoc(`users/${uid}/answer-bank.json`,bank);
  await putFile(`users/${uid}/screenshots/sample.png`,Buffer.from("test"),"image/png");
  for (const prefix of ["runner-tokens","api-keys","runner-links"]) await putDoc(`${prefix}/${uid}.json`,{userId:uid,code:uid.toUpperCase()});
  await putDoc(`runner-link-codes/${uid.toUpperCase()}.json`, {secret:uid});
}
await assert.rejects(eraseAccountData("../",[]));
assert(await eraseAccountData("user1",[]));
assert(await eraseAccountData("user1",[]));
for (const uid of ["user1","user10"]) {
  assert.equal(existsSync(".data/users/"+uid),uid==="user10");
  for (const prefix of ["runner-tokens","api-keys","runner-links"]) assert.equal(!!await getDoc(`${prefix}/${uid}.json`),uid==="user10");
  assert.equal(!!await getDoc(`runner-link-codes/${uid.toUpperCase()}.json`),uid==="user10");
}
console.log("Mixpanel questions, reuse boundaries and account isolation passed");
