import assert from "node:assert/strict";
import { TEST_PROFILE } from "./test-profile.mjs";
import { descriptionSkills, postingSkills, resumeScorer } from "../src/lib/jobs/resume-score";
import { recentListings, rankListings, type Listing } from "../src/lib/jobs/boards";

const score = resumeScorer(TEST_PROFILE);
const stack = postingSkills("AWS, Python, Kubernetes, Java, React and SQL.");
const title = "Software Engineer";
assert.equal(score(title).percent,null);
assert.equal(score("Senior Software Engineer",stack).percent,score("Sr. Software Engineer",stack).percent);
assert.ok(score(title,stack).rank > score("Software Engineer 3",stack).rank);
assert.ok(score(title,stack).rank > score(title,["Java","Spark","Scala"]).rank);
assert.ok(!score("Business Intelligence Associate",["SQL","Tableau","Power BI"]).recommend);
assert.ok(score("Software Engineer (Java)",stack).missing.includes("Java"));
assert.deepEqual(postingSkills("JavaScript and C++ with CI/CD"),["JavaScript","C++","CI/CD"]);
assert.deepEqual(descriptionSkills("We sell Salesforce.\nAbout the role\nUse MongoDB, SQL, Python.\nBenefits\nExcel", "MongoDB"),["SQL","Python"]);
const analyst = resumeScorer({...TEST_PROFILE,roles:[{...TEST_PROFILE.roles[0],title:"Business Intelligence Associate",bullets:[]}],skills:{tools:["Power BI","Tableau","SQL"]},projects:[]});
assert.ok(analyst("Business Intelligence Associate",["SQL","Tableau","Power BI"]).rank > analyst(title,stack).rank);
const listings = ["Remote","India","Remote - United States","Bengaluru","Worldwide"].map(location=>({location,title,skills:stack,remote:true} as Listing));
assert.deepEqual(rankListings(listings,{query:"",profile:TEST_PROFILE,searchCountry:"India",strictCountry:true}).map(l=>l.location),["India","Bengaluru"]);
console.log("Role, level, skill, profile and country checks passed");

const now = Date.UTC(2026,11,18);
const dated = [0,30,31,-1].map(days=>({...listings[1],postedAt:new Date(now-days*86400000).toISOString()}));
assert.deepEqual(recentListings([...dated,listings[1]],"30",now),dated.slice(0,2));
