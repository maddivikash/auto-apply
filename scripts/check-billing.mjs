import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { claimSubmission, applicationBalance, insertApplications, removeChargedApplication, grantPurchase, trialExhausted, hasPro } from "../src/lib/docs";
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE docs(path TEXT PRIMARY KEY, body TEXT NOT NULL, updated_at TEXT NOT NULL)");
process.env.TURSO_DATABASE_URL = "https://test.invalid";
process.env.TURSO_AUTH_TOKEN = "test";
globalThis.fetch = async (_, options) => {
  const results = JSON.parse(String(options?.body)).requests.map(({stmt}) => {
    if (!stmt) return {};
    const rows = db.prepare(stmt.sql).all(...stmt.args.map(a => a.value)).map(row =>
      Object.values(row).map(value => ({type:"text",value:String(value)})));
    return {response:{result:{rows}}};
  });
  return Response.json({results});
};
const queue = (id) => insertApplications("u", [{id,userId:"u",status:"submit_requested"}]);
const submit = id => db.prepare("UPDATE docs SET body=json_set(body,'$.status','submitted') WHERE path=?").run("users/u/applications/"+id+".json");
const claim = id => claimSubmission("u",id,"submit_requested");
assert.ok((await Promise.all(Array.from({length:12},(_,i)=>queue(String(i))))).every(Boolean));
assert.equal(await trialExhausted("u"),false);
await removeChargedApplication("u","11");
assert.deepEqual(await applicationBalance("u"),{used:0,cap:3});
submit("0");
submit("1");
assert.equal(await queue("extra"),true);
assert.equal((await Promise.all(["2","3","4","2"].map(claim))).filter(Boolean).length,1);
assert.equal(await trialExhausted("u"),false);
assert.equal(await queue("still-preparing"),true);
submit("2");
assert.equal(await trialExhausted("u"),true);
assert.equal(await claim("4"),false);
await removeChargedApplication("u","0");
assert.equal(await queue("over"),false);
await grantPurchase("u","cs_1");
await grantPurchase("u","cs_1");
assert.deepEqual(await applicationBalance("u"),{used:3,cap:103});
assert.equal(await hasPro("u"),true);
assert.equal(await trialExhausted("u"),false);
assert.equal(await claim("4"),true);
submit("4");
for(let i=0;i<99;i++){assert.equal(await queue("a"+i),true);submit("a"+i)}
assert.equal(await hasPro("u"),false);
assert.equal(await queue("over"),false);
await grantPurchase("u","cs_2");
assert.equal(await queue("more"),true);
console.log("Submission-only billing, pending jobs, concurrent dispatch, deletion and upgrades passed");

import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/route";
import { accountPlans } from "../src/lib/billing";
const secret = process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock";
process.env.STRIPE_USD_LINK_ID = "plink_mock";
const { PLANS } = await import("../src/lib/plans");
PLANS[1].href = "https://example.invalid/pay";
const ref = new URL(accountPlans("user_demo")[1].href).searchParams.get("client_reference_id");
async function deliver(amount, key = secret) {
  const payload = JSON.stringify({type:"checkout.session.completed",data:{object:{
    id:"cs_mock",mode:"payment",payment_status:"paid",currency:"usd",amount_total:amount,
    payment_link:"plink_mock",client_reference_id:ref,livemode:false
  }}});
  const signature = Stripe.webhooks.generateTestHeaderString({payload,secret:key});
  return POST(new Request("https://test.invalid/api/stripe",{method:"POST",headers:{"stripe-signature":signature},body:payload}));
}
assert.equal((await deliver(500,"wrong")).status,400);
await deliver(1);
assert.equal(await hasPro("user_demo"),false);
await deliver(500);
assert.equal(await hasPro("user_demo"),true);
console.log("Webhook checks passed");
