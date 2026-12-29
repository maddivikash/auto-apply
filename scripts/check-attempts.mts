import assert from "node:assert/strict";
import type { Application } from "../src/lib/store";
import { recordFailure, repeatedFailure, retryState, sampleContact } from "../src/lib/apply/attempts";
for (const auto of [true,false]) {
  const app = {status:"filling", job:{}, questions:[], resumePdfUrl:"app://test",retryAuto:auto} as unknown as Application;
  recordFailure(app);
  recordFailure(app);
  assert.equal(repeatedFailure(app),false);
  retryState(app);
  assert.equal(app.status,"approved");
  assert.equal(!!app.autoSubmitApproval,auto);
  recordFailure(app);
  assert.equal(repeatedFailure(app),true);
  assert.equal(sampleContact(app,"person@example.com"),true);
}
const legacy = {status:"failed",questions:[]} as unknown as Application;
retryState(legacy);
assert.equal(legacy.status,"queued");
assert.equal(legacy.autoAfterPrep,false);
recordFailure(legacy);
assert.ok(repeatedFailure(legacy));
console.log("Retry mode, repeated failures and sample contact checks passed");

const { Settings } = await import("../src/lib/profile/types");
const { withProfileFallback, refreshAnswers } = await import("../src/lib/apply/answers");
const { TEST_PROFILE } = await import("./test-profile.mjs");
const real = "candidate@company.test";
const known = withProfileFallback(Settings.parse({ email:"old@example.com" }),{ ...TEST_PROFILE, email:real });
assert.equal(known.email, real);
for (const status of ["ready","filled","submitted","code_required"] as const) {
  const app = { status, job:{}, resumePdfUrl:"app://resume", filledScreenshotUrl:"old",
    questions:[{ label:"Email",type:"text",source:"user",answer:"old@example.com",required:true,needsHuman:false },
      {label:"Other",source:"user",answer:"Keep this",needsHuman:false}] } as unknown as Application;
  refreshAnswers(app,known);
  assert.equal(app.questions[0].answer,status === "submitted" ? "old@example.com" : real);
  assert.equal(app.questions[1].answer,"Keep this");
  assert.equal(app.status,status === "filled" ? "approved" : status);
  assert.equal(app.autoSubmitApproval,undefined);
  if (status === "filled") assert.equal(app.filledScreenshotUrl,undefined);
  assert.equal(sampleContact(app,known.email),status === "submitted");
}
console.log("Saved contact precedence, safe refill, review and completed applications passed");
