import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { insertApplications, removeChargedApplication, grantPurchase, trialExhausted, hasPro } from "../src/lib/docs";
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
const queue = (id) => insertApplications("u", [{id,userId:"u"}]);
assert.equal((await Promise.all(Array.from({length:12},(_,i)=>queue(String(i))))).filter(Boolean).length,3);
assert.equal(await trialExhausted("u"),true);
await removeChargedApplication("u","0");
assert.equal(await queue("4"),false);
await grantPurchase("u","cs_1");
await grantPurchase("u","cs_1");
assert.equal(await hasPro("u"),true);
assert.equal(await trialExhausted("u"),false);
assert.equal(await insertApplications("u", Array.from({length:99},(_,i)=>({id:"a"+i,userId:"u"}))),true);
assert.equal(await insertApplications("u", ["b","c"].map(id=>({id,userId:"u"}))),false);
assert.equal(await queue("last"),true);
assert.equal(await hasPro("u"),false);
assert.equal(await queue("over"),false);
await grantPurchase("u","cs_2");
assert.equal(await queue("more"),true);
console.log("Quota checks passed");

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
