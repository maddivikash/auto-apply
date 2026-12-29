import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { applicationBalance, eraseAccountData, registerSignup, putDoc } from "../src/lib/docs.ts";
import { referralEmailKeys } from "../src/lib/referral.ts";

// Exercise the production SQL in memory, without contacting Turso or Clerk.
process.env.TURSO_DATABASE_URL = "https://test.invalid";
process.env.TURSO_AUTH_TOKEN = "local-test";
process.env.REFERRAL_IDENTITY_SECRET = "local-test-only";
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE docs(path TEXT PRIMARY KEY,body TEXT NOT NULL,updated_at TEXT NOT NULL); CREATE TABLE files(path TEXT PRIMARY KEY)");
globalThis.fetch = async (_, options) => {
  const { requests } = JSON.parse(String(options?.body));
  return Response.json({ results:requests.map(({stmt}) => {
    if (!stmt) return {type:"ok"};
    const rows = db.prepare(stmt.sql).all(...(stmt.args ?? []).map(a=>a.value)).map(row =>
      Object.values(row).map(value => ({type:"text",value:String(value)})));
    return {type:"ok",response:{result:{rows}}};
  })});
};
const email = ["Test.User+demo@gmail.com"];
const alias = ["testuser@googlemail.com"];
assert.deepEqual(referralEmailKeys(email),referralEmailKeys(alias));
assert.notDeepEqual(referralEmailKeys(["a.b@example.org"]),referralEmailKeys(["ab@example.org"]));
assert.equal(await registerSignup("empty",[],"owner"),false);
assert.equal(await registerSignup("self",["self@example.org"],"self"),false);
assert.equal(await registerSignup("first",email,"owner"),true);
assert.equal(await registerSignup("first",email,"owner"),false);
assert.equal(await eraseAccountData("first",email),true);
assert.equal(await registerSignup("recreated",alias,"owner"),false);
assert.equal(await registerSignup("other",email,"secondOwner"),false);
assert.equal((await applicationBalance("owner")).referralCredits,10);
assert.equal((await applicationBalance("secondOwner")).referralCredits,0);
assert.equal(db.prepare("SELECT count(*) AS n FROM docs WHERE path LIKE 'users/%/notifications/%'").get()?.n,1);
assert.equal(db.prepare("SELECT count(*) AS n FROM docs WHERE path LIKE '%@%' OR body LIKE '%@%'").get()?.n,0);
await registerSignup("normal",["ordinary@example.org"]);
await eraseAccountData("normal",["ordinary@example.org"]);
assert.equal(await registerSignup("normalAgain",["ordinary@example.org"],"owner"),false);
await eraseAccountData("preRollout",["old@example.org"]);
assert.equal(await registerSignup("returned",["old@example.org"],"owner"),false);
await putDoc("referrals/claims/legacy","owner");
assert.equal(await registerSignup("legacy",["legacy@example.org"],"secondOwner"),false);
assert.equal(await registerSignup("legacyAgain",["legacy@example.org"],"owner"),false);
const race = await Promise.all(["one","two"].map(id=>registerSignup(id,["new@example.org"],id+"Owner")));
assert.equal(race.filter(Boolean).length,1);
assert.equal((await applicationBalance("owner")).referralCredits,20);
db.close();
console.log("First-time awards, repeat signups, legacy claims, aliases, deletion and competing invites passed");
