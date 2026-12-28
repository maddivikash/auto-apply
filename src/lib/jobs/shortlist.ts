import type { Profile, Settings } from "../profile/types";
import type { Listing } from "./boards";
import { fetchJob } from "./fetch";
import { postingSkills, resumeScorer } from "./resume-score";
import { jobTerms, profileText, scoreText } from "../resume/match";
import { singleJobCountry } from "../defaults";
import { searchCountryForLocation } from "./countries";

// Only board identifiers go to public APIs. Never send profile text to employers.
async function loadDescription(job: Listing) {
  const { board, token, id } = job;
  if (![token, id].every(v => /^[\w.-]+$/.test(v) && v !== "." && v !== "..")) return "";
  const base = { greenhouse: "https://job-boards.greenhouse.io", lever: "https://jobs.lever.co", ashby: "https://jobs.ashbyhq.com" }[board];
  const path = board === "greenhouse" ? token + "/jobs/" + id : token + "/" + id;
  return (await fetchJob(base + "/" + path, AbortSignal.timeout(6500))).description;
}

export async function shortlist(ranked: Listing[], profile: Profile, settings: Settings,
  seen: Set<string>, load = loadDescription) {
  const candidates: Listing[] = [];
  const urls = new Set(seen);
  for (const job of ranked) {
    if (urls.has(job.url)) continue;
    urls.add(job.url);
    candidates.push(job);
    if (candidates.length === 10) break;
  }
  const text = profileText(profile);
  const compare = resumeScorer(profile);
  const years = Number(settings.yearsExperience.match(/\d+(?:\.\d+)?/)?.[0]);
  const authorized = settings.workAuthorizedCountries.split(",").map(s => (searchCountryForLocation(s) || s.trim()).toLowerCase());
  const reviews = await Promise.all(candidates.map(async job => {
    try {
      const description = (await load(job)).trim();
      if (description.length < 150) return null;
      const body = description.split(/\n\s*(?:benefits|perks|equal opportunity|what we offer)\b/i)[0];
      const [core, preferred = ""] = body.split(/\n\s*(?:preferred qualifications|nice to have|bonus points|preferred skills)\b/i);
      const required = core.split(/\n\s*(?:minimum qualifications|requirements|what you bring|what we.re looking for|qualifications)\b/i).at(-1) || core;
      const terms = jobTerms(core, 40, [job.company]);
      if (terms.size < 5) return null;
      const content = scoreText(terms, text);
      const must = postingSkills(required);
      const extras = postingSkills(preferred).filter(s => !must.includes(s));
      const skills = compare(job.title, [...new Set([...must,...postingSkills(core),...extras])]);
      const titleFit = skills.titleFit;
      if (titleFit < 0.3 && skills.hits.length < 2) return null;
      const fraction = (list:string[]) => list.filter(s => skills.hits.includes(s)).length / list.length;
      const minimum = Number(required.match(/\b(\d{1,2})\s*(?:\+|[-–]\s*\d+)?\s*(?:years?|yrs?)\b/i)?.[1]);
      // Normalize only over requirements actually stated. Missing evidence never earns full marks.
      let points = 25 * titleFit + 40 * content.score / 100;
      let weights = 65;
      if (must.length) { points += 25 * fraction(must); weights += 25; }
      if (extras.length) { points += 5 * fraction(extras); weights += 5; }
      if (minimum > 0) { points += 15 * Math.min(1, (years || 0) / minimum); weights += 15; }
      const place = singleJobCountry(job.location);
      const noSponsor = /(?:cannot|unable to|do not|not able to|will not) (?:provide |offer )?(?:visa )?sponsor|no (?:visa )?sponsorship/i.test(description);
      const checkVisa = noSponsor && place && !authorized.includes(place.toLowerCase()) && settings.sponsorshipElsewhere === "Yes";
      const gaps = must.filter(s => !skills.hits.includes(s)).slice(0, 2);
      if (minimum > 0 && !(years >= minimum)) gaps.unshift(minimum + "+ years requested");
      if (checkVisa) gaps.unshift("Check work authorization");
      const percent = Math.max(0, Math.round(100 * points / weights) - (checkVisa ? 15 : 0));
      return { title:job.title, company:job.company, location:job.location, url:job.url,
        percent, hits:skills.hits.slice(0,3), gaps };
    } catch { return null; }
  }));
  const scored = reviews.filter(r => r !== null).sort((a,b) => b.percent - a.percent);
  return { top:scored.slice(0,3), reviewed:scored.length, attempted:candidates.length };
}
