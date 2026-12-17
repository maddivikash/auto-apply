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
