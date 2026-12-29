import assert from "node:assert/strict";
import { applicationMail, rewardMail, testMail, requestMail } from "../src/lib/application-mail";
import type { Application } from "../src/lib/store";

const app = { id:"app-1", job:{company:"Smith & Jones", title:"<Engineer>"}, questions:[{label:"<script>",needsHuman:true}], url:"https://example.org", submittedAt:"2026-01-02T12:00:00Z" } as unknown as Application;
const kinds = ["submitted","filled","code","ready","unsupported"] as const;
const mails = kinds.map(kind => applicationMail(kind,app));
for (const mail of mails) {
  assert.match(mail.html,/\/a\/app-1"/);
  assert.match(mail.html,/Smith &amp; Jones/);
  assert.doesNotMatch(mail.html,/<script>|<Engineer>/);
}
assert.match(mails[0].html,/2 January 2026/);
assert.doesNotMatch(mails[0].html,/Nothing is submitted/);
for (const mail of [...mails,rewardMail(),requestMail({email:"test@example.com"}),testMail("Sender")]) {
  assert.match(mail.html,/^<!doctype html>/);
  assert.match(mail.html,/name="viewport"/);
  assert.match(mail.html,/role="presentation"/);
  assert.match(mail.html,/href="/);
}
console.log("Eight transactional email templates passed");
