import type { Profile } from "../profile/types";

const ignore = new Set("the a an and of for to in with or remote hybrid onsite fulltime india usa uk ii iii iv".split(" "));
const level = /^(senior|junior|lead|principal|staff|intern|director|associate|sr|jr)$/;
function terms(value: string) {
  const normalized = value.toLowerCase().replace(/\b(front|back)[ -]end\b/g, "$1end")
    .replace(/full[ -]stack/g, "fullstack").replace(/\bswe\b/g, "software engineer")
    .replace(/\bdeveloper\b/g, "engineer").replace(/\bsr\b/g, "senior").replace(/\bjr\b/g, "junior");
  return new Set((normalized.match(/[\p{L}\d]+[+#]*/gu) ?? []).filter(t => !ignore.has(t) && !/^\d+$/.test(t)));
}

// Weighted title coverage. Compile the resume once per search, never send it to a board.
export function resumeScorer(profile: Profile) {
  const roles = terms(profile.roles.map(r => r.title).join(" "));
  const skills = terms([...Object.values(profile.skills).flat(), ...profile.projects.map(p => p.stack),
    ...profile.roles.flatMap(r => r.bullets.flatMap(b => b.tags))].join(" "));
  return (title: string) => {
    let total = 0, matched = 0;
    const hits: string[] = [];
    for (const term of terms(title)) {
      const weight = level.test(term) ? 0.5 : /^(engineer|manager|specialist|analyst|consultant)$/.test(term) ? 1 : 2;
      total += weight;
      if (roles.has(term) || (!level.test(term) && skills.has(term))) {
        matched += weight;
        hits.push(term);
      }
    }
    return { percent: total ? Math.round(100 * matched / total) : 0, hits };
  };
}
