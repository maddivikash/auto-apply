/**
 * CLI: npx tsx scripts/generate.ts <job-url> [--out samples] [--layout-only]
 * Fetches the posting, tailors the resume with Workers AI, validates, renders a PDF,
 * and writes the JSON, HTML and PDF next to each other for review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchJob } from "../src/lib/jobs/fetch";
import { tailorResume, sanitize, validate } from "../src/lib/resume/tailor";
import type { TailoredResume } from "../src/lib/resume/schema";
import { renderPdf } from "../src/lib/resume/render";
import { MASTER } from "../src/lib/profile/master";

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith("--"));
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "samples";
const layoutOnly = args.includes("--layout-only");
mkdirSync(out, { recursive: true });

async function main() {
  if (layoutOnly) {
    const r = masterAsTailored();
    const res = await renderPdf(r, MASTER);
    writeFileSync(join(out, "layout-check.pdf"), res.pdf);
    writeFileSync(join(out, "layout-check.html"), res.html);
    console.log(`layout-check.pdf written, content height ${res.heightPx}px, overflow=${res.overflow}`);
    return;
  }
  if (!url) throw new Error("usage: generate.ts <job-url> [--out dir] [--layout-only]");
  const job = await fetchJob(url);
  console.log(`[${job.board}] ${job.company}: ${job.title} (${job.location}) desc=${job.description.length} chars, questions=${job.questions.length}`);
  const t0 = Date.now();
  const result = await tailorResume(job, MASTER);
  const resume = sanitize(result.resume);
  const warnings = [...result.warnings, ...validate(resume, MASTER)];
  console.log(`tailored in ${((Date.now() - t0) / 1000).toFixed(1)}s, headline: ${result.resume.headline}`);
  console.log("JD summary:", result.jdSummary);
  for (const n of result.fitNotes) console.log(" fit:", n);
  for (const w of warnings) console.log(" WARN:", w);
  const res = await renderPdf(resume, MASTER);
  const slug = `${job.company}-${job.title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  writeFileSync(join(out, `${slug}.pdf`), res.pdf);
  writeFileSync(join(out, `${slug}.html`), res.html);
  writeFileSync(join(out, `${slug}.json`), JSON.stringify({ job: { ...job, description: job.description.slice(0, 2000) }, result, resume: res.resume, warnings, heightPx: res.heightPx, overflow: res.overflow, trims: res.trims, scale: res.scale }, null, 2));
  console.log(`${slug}.pdf written, content height ${res.heightPx}px, overflow=${res.overflow}, scale=${res.scale}, trims=${res.trims.join(" > ") || "none"}`);
}
main().catch((e) => { console.error(e); process.exit(1); });

/** The master profile rendered as-is, used to check layout without an LLM. */
function masterAsTailored(): TailoredResume {
  const [vmock, karomi] = MASTER.roles;
  const pick = (ids: string[]) => ids.map((id) => vmock.bullets.find((b) => b.id === id)!.text);
  return {
    roles: [
      { company: vmock.company, title: vmock.title, start: vmock.start, end: vmock.end, groups: [
        { heading: "Agentic AI Workloads in Production", bullets: pick(["agent-prod", "mcp-server", "tool-framework"]) },
        { heading: "LLM Observability, Evaluation and Cost Control", bullets: pick(["observability", "cost-tracking", "evals-gate"]) },
        { heading: "Platform, Deployment and Reliability", bullets: pick(["k8s-ops", "internal-tooling", "migration"]) },
        { heading: "Python, Data and Retrieval", bullets: pick(["latency", "rag"]) }
      ] },
      { company: karomi.company, title: karomi.title, start: karomi.start, end: karomi.end, groups: [
        { heading: karomi.title, bullets: [karomi.bullets[0].text] }
      ] }
    ],
    projects: [{ name: MASTER.projects[0].name, stack: MASTER.projects[0].stack, year: MASTER.projects[0].year, bullets: [MASTER.projects[0].bullets[1]] }],
    skills: Object.entries(MASTER.skills).slice(0, 6).map(([label, items]) => ({ label, items })),
    achievements: MASTER.achievements
  };
}
