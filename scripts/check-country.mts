import assert from "node:assert/strict";
import { rankListings, type Listing } from "../src/lib/jobs/boards";
import { TEST_PROFILE } from "./test-profile.mjs";
import { withProfileFallback } from "../src/lib/apply/answers";
import { Settings } from "../src/lib/profile/types";

const listings: Listing[] = ["Bengaluru", "Remote - United States", "Dubai", "Worldwide", "London"].map((location, i) => ({
  board: "lever", id: String(i), title: "Software Engineer", company: "Demo", token: "demo",
  remote: i === 1 || i === 3, url: "https://example.com/" + i, location
}));
const matches = (searchCountry: string) => rankListings(listings, { query: "", searchCountry, profile: TEST_PROFILE }).map(l => l.location);
assert.deepEqual(matches("India"), ["Bengaluru", "Worldwide"]);
assert.deepEqual(matches("United States"), ["Remote - United States", "Worldwide"]);
assert.deepEqual(matches("United Arab Emirates"), ["Dubai", "Worldwide"]);
const answers = (workAuthorizedCountries: string) => withProfileFallback(Settings.parse({ searchCountry: "Germany", workAuthorizedCountries }), TEST_PROFILE);
assert.equal(answers("").workAuthorizedCountries, "");
assert.equal(answers("Canada").workAuthorizedCountries, "Canada");
console.log("Country filtering and separate work authorization passed");
