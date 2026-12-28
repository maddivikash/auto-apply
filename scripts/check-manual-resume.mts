import assert from "node:assert/strict";
import { fromProfile, Manual, manualHtml } from "../src/lib/resume/manual";
import { SAMPLE_PROFILE } from "../src/lib/resume/sample";
import { TEMPLATE_IDS } from "../src/lib/resume/templates";

const before=JSON.stringify(SAMPLE_PROFILE);
for(const id of TEMPLATE_IDS){
  const doc=fromProfile(SAMPLE_PROFILE,id);
  doc.roles.push(...Array(4).fill({title:"Extra",company:"Extra",start:"2020",end:"2021",details:"<test>\nFinal bullet"}));
  const html=manualHtml(Manual.parse(doc));
  assert.equal(html.split("Final bullet").length,5);
  assert(html.includes("&lt;test&gt;"));
  assert(!html.includes("undefined"));
  assert(!manualHtml(fromProfile(null,id)).includes("<h2>Education"));
  assert(!Manual.safeParse({...doc,template:"unknown"}).success);
}
assert.equal(JSON.stringify(SAMPLE_PROFILE),before);
console.log("Manual resume checks passed");
