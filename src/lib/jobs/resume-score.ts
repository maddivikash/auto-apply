import type { Profile } from "../profile/types";

// Store only compact terms from each posting in the shared board cache.
const vocabulary = [
  "JavaScript","TypeScript","Java","Python","Ruby","Rust","Scala","Kotlin","Swift","C++","C#","PHP","Golang",
  "React","Angular","Vue","Node.js","Next.js","Django","FastAPI","Spring","Rails","iOS","Android","Flutter",
  "AWS","Azure","GCP","Linux","Docker","Kubernetes","Terraform","Kafka","Redis","GraphQL","REST","gRPC",
  "microservices","distributed systems","observability","CI/CD","DevOps","PostgreSQL","MySQL","MongoDB","SQL",
  "Snowflake","Spark","Airflow","Databricks","dbt","ETL","data modeling","data analysis","data engineering",
  "Tableau","Power BI","Excel","Looker","business intelligence","statistics","machine learning","deep learning",
  "PyTorch","TensorFlow","LLM","NLP","computer vision","generative AI","cybersecurity","network security","IAM",
  "product strategy","product management","roadmap","A/B testing","user research","UX","UI","Figma","prototyping",
  "market research","project management","stakeholder management","Agile","Scrum","Jira","Salesforce","CRM",
  "HubSpot","lead generation","account management","B2B","SaaS","SEO","content marketing","digital marketing",
  "Google Analytics","financial modeling","accounting","forecasting","budgeting","recruiting","payroll","operations",
  "supply chain","procurement","customer success","customer support","quality assurance","test automation","Selenium"
];
const dictionary = new Map(vocabulary.map(word => [word.toLowerCase(), word]));
const skillPattern = new RegExp("(?<![a-z0-9])(" + vocabulary.map(s => s.replace(/[+.]/g, "\\$&")).join("|") + ")(?![a-z0-9])", "gi");
export function postingSkills(text = "") {
  const counts = new Map<string,number>();
  const clean = text.replace(/\bGo\b(?=\s*[,/)]|\s+(?:programming|language|developer|engineer)\b)/g,"Golang")
    .replace(/\bLLMs\b/gi,"LLM").replace(/\bNodeJS\b/gi,"Node.js").replace(/\bK8s\b/gi,"Kubernetes");
  for (const match of clean.matchAll(skillPattern)) {
    const skill = dictionary.get(match[0].toLowerCase())!;
    counts.set(skill, (counts.get(skill) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a,b) => counts.get(b)! - counts.get(a)!).slice(0,16);
}

// Prefer job-specific sections over company introductions and benefits.
export function descriptionSkills(description: string, company: string) {
  const start = /(?:^|\n)\s*(?:about (?:the|this) (?:role|job)|what you(?:’|'| wi)ll do|responsibilities|requirements|qualifications|the role|your impact)\b/im.exec(description);
  const relevant = description.slice(start?.index ?? 0).split(/(?:^|\n)\s*(?:benefits|perks|equal (?:employment )?opportunity|compensation|what we offer|accommodations|our commitment to)\b/im)[0];
  return postingSkills(relevant).filter(skill => skill.toLowerCase() !== company.trim().toLowerCase());
}

const ignored = new Set("the a an and of for to in with or remote hybrid onsite fulltime india usa uk".split(" "));
const levels = ["intern","junior","associate","senior","lead","staff","principal","director","i","ii","iii","iv","v"];
function role(title: string) {
  const words = title.toLowerCase().replace(/\b(front|back)[ -]end\b/g,"$1end").replace(/full[ -]stack/g,"fullstack")
    .replace(/\b(swe|sde)\b/g,"software engineer").replace(/\b(developer|engineering)\b/g,"engineer")
    .replace(/\bsr\b/g,"senior").replace(/\bjr\b/g,"junior").replace(/\b([1-5])\b/g,(_,n) => ["","i","ii","iii","iv","v"][Number(n)])
    .match(/[\p{L}\d]+[+#]*/gu) ?? [];
  const level = words.filter(t => levels.includes(t)).join(" ");
  const terms = new Set(words.filter(t => !ignored.has(t) && !levels.includes(t)));
  return { level, terms };
}

const weight = (word: string) => /^(engineer|manager|specialist|analyst|consultant|designer)$/.test(word) ? 1 : 2;
const sum = (words: string[]) => words.reduce((n,t) => n + weight(t),0);

export function resumeScorer(profile: Profile) {
  const roles = profile.roles.map(r => ({...role(r.title), title:r.title}));
  const evidence = [
    ...Object.values(profile.skills).flat(), ...profile.projects.flatMap(p => [p.stack,...p.tags,...p.bullets]),
    ...profile.roles.flatMap(r => [r.title,...r.bullets.flatMap(b => [b.text,...b.tags])])
  ];
  const skills = new Set(evidence.flatMap(t => postingSkills(t === "Go" ? "Golang" : t)));
  const demonstrated = new Set([
    ...profile.roles.flatMap(r => r.bullets.flatMap(b => [b.text, ...b.tags])),
    ...profile.projects.flatMap(p => [p.stack, ...p.bullets])
  ].flatMap(t => postingSkills(t)));
  const hasNonInternRole = roles.some(r => !r.level.includes("intern"));
  return (title: string, listed: string[] = []) => {
    const target = role(title);
    const requested = [...new Set([...postingSkills(title), ...listed])];
    const hits = requested.filter(s => skills.has(s));
    const missing = requested.filter(s => !skills.has(s));
    // Compare with a single role. Symmetric overlap penalizes missing specialties
    // and prevents unrelated roles sharing only "manager" from scoring highly.
    let best = 0, closest = "";
    for (const past of roles) {
      const common = [...target.terms].filter(t => past.terms.has(t));
      const overlap = 2 * sum(common) / (sum([...target.terms]) + sum([...past.terms]) || 1);
      const levelFit = target.level === past.level ? 1 : !target.level || !past.level ? 0.5 : 0;
      const points = overlap * (45 + 10 * levelFit);
      if (points > best) { best = points; closest = past.title; }
    }
    // A short title alone cannot substantiate a percentage.
    const scored = listed.length > 0 && requested.length >= 2;
    // Cheap catalog ranking: sparse tags carry less weight, and skills used in
    // actual work get more credit than a skills-list mention. No network calls.
    const evidenceCount = hits.reduce((n, skill) => n + (demonstrated.has(skill) ? 1 : 0.8), 0);
    const coverage = evidenceCount / (requested.length || 1);
    const confidence = requested.length / (requested.length + 2);
    const internshipPenalty = hasNonInternRole && target.level.includes("intern") ? 9 : 0;
    const points = Math.max(0, best + 45 * coverage * (0.65 + 0.35 * confidence) - internshipPenalty);
    const percent = scored ? Math.round(points) : null;
    return { titleFit: best / 55, percent, hits, missing, closest: best >= 20 ? closest : "", rank: scored ? points : best * 0.8,
      recommend: scored && best >= 20 && hits.length > 0 && points >= 50 };
  };
}
