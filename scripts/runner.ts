/**
 * Local runner. Polls the web app for approved applications, fills the form in a
 * visible Chromium window, screenshots it, and reports "filled". It keeps that
 * tab open and submits only when the app says submit_requested.
 *
 *   APP_URL=https://lazyapply.online RUNNER_TOKEN=... npx tsx scripts/runner.ts
 */
import { phoneParts } from "../src/lib/apply/phone";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir, homedir, platform } from "node:os";
import { execFile, execFileSync } from "node:child_process";
import { answerFor } from "../src/lib/defaults";
import { resumeFileName } from "../src/lib/resume/filename";
import { parsedEducation, degreeOptionPatterns, disciplineScore, schoolQueries, DISCIPLINE_MIN } from "../src/lib/apply/education";
import { discoverLiveFields, findEmptyRequiredLive } from "../src/lib/apply/discover";
import { pickSuggestion, leverLocationPicked, ensureLeverLocation } from "../src/lib/apply/autocomplete";
import type { Application, QuestionState } from "../src/lib/store";
import type { Settings } from "../src/lib/profile/types";

let SETTINGS: Settings;

const APP_URL = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const TOKEN = process.env.RUNNER_TOKEN;
if (!TOKEN) throw new Error("RUNNER_TOKEN is required");
const POLL_MS = Number(process.env.RUNNER_POLL_MS || 8000);
/** Test mode: fill everything, take the screenshot, never press Submit. Real forms stay untouched by fake applications. */
const DRY_RUN = process.env.RUNNER_DRY_RUN === "1";
const PROFILE_DIR = process.env.RUNNER_PROFILE || "chrome-profile";
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

const api = async (path: string, init?: RequestInit) => {
  const r = await fetch(`${APP_URL}/api/runner${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", "x-runner-client": process.env.RUNNER_CLIENT || "repo", ...(init?.headers || {}) } });
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${await r.text()}`);
  return r.json();
};
const report = (id: string, body: Record<string, unknown>) => api(`/${id}`, { method: "POST", body: JSON.stringify(body) });

type Live = { page: Page; app: Application; filledAt: number };
const live = new Map<string, Live>();
const inFlight = new Set<string>();
let browser: Browser | BrowserContext | null = null;
/** When each host last accepted a submit, and until when a host is backing off after a spam flag. */
let lastSubmitAt = 0;
let dryRunAnnounced = false;
/** Automatic re-submits after a spam flag, per application, before the user is asked. */
const flagRetries = new Map<string, number>();
const MAX_FLAG_RETRIES = 2;
const hostBackoffUntil = new Map<string, number>();
const SUBMIT_GAP_MS = 90_000;
const SPAM_BACKOFF_MS = 6 * 60_000;
const jitter = (min: number, max: number) => min + Math.random() * (max - min);
/**
 * Type an answer the way a person would, without hitting Playwright's 30 s action limit: short values
 * key by key, long ones (essay answers run to hundreds of characters) pasted in one go and then
 * nudged with a final keystroke so the form's input handlers still fire.
 */
async function typeAnswer(el: Locator, value: string) {
  if (value.length <= 120) { await el.pressSequentially(value, { delay: 15, timeout: 8000 }); return; }
  await el.fill(value.slice(0, -1));
  await el.pressSequentially(value.slice(-1), { delay: 40 });
}

// One runner per machine. A second instance would fill the same form twice.
import { existsSync, readFileSync as readSync, unlinkSync } from "node:fs";
// One runner per target server and browser profile: the production runner and a dry-run test runner may coexist.
const LOCK = join(tmpdir(), `auto-apply-runner-${PROFILE_DIR}-${APP_URL.replace(/[^a-z0-9]+/gi, "_")}.lock`);
if (existsSync(LOCK)) {
  const pid = Number(readSync(LOCK, "utf8"));
  let alive = false; try { process.kill(pid, 0); alive = true; } catch {}
  if (alive) { console.error(`Another runner is already running (pid ${pid}). Exiting.`); process.exit(1); }
}
writeFileSync(LOCK, String(process.pid));
process.on("exit", () => { try { unlinkSync(LOCK); } catch {} });
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

/**
 * The user's own Chrome with a persistent profile, so the forms see an ordinary browser with real cookies
 * and history, not Playwright's bundled Chromium announcing itself as automated. These are the user's own
 * applications; the point is not to be misfiled as spam, not to hide anything.
 */
// ---- Keep the person's focus -------------------------------------------------------
/**
 * Chrome activates itself whenever the runner launches it or opens a tab, which yanks the person out of
 * whatever they were doing. On macOS, remember the app in front and hand focus straight back to it
 * (lsappinfo and `open -b` need no accessibility permission). Chrome stays visible, just behind.
 */
function frontApp(): string | undefined {
  if (platform() !== "darwin") return undefined;
  try {
    const asn = execFileSync("lsappinfo", ["front"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const info = execFileSync("lsappinfo", ["info", "-only", "bundleid", asn], { stdio: ["ignore", "pipe", "ignore"] }).toString();
    return /"CFBundleIdentifier"="([^"]+)"/.exec(info)?.[1];
  } catch { return undefined; }
}
function restoreFocus(bundle: string | undefined) {
  if (!bundle || /chrome|chromium/i.test(bundle)) return;
  // Chrome may grab focus a moment after the tab opens; give it back a few times over two seconds.
  for (const ms of [0, 400, 1200, 2200]) setTimeout(() => { if (frontApp() !== bundle) execFile("open", ["-b", bundle], () => {}); }, ms);
}
/** Run a browser action that would otherwise steal focus, then put the person's app back in front. */
async function withFocusKept<T>(action: () => Promise<T>): Promise<T> {
  const before = frontApp();
  try { return await action(); } finally { restoreFocus(before); }
}

async function getBrowser(): Promise<Browser | BrowserContext> {
  if (browser && (("isConnected" in browser && browser.isConnected()) || !("isConnected" in browser))) return browser;
  if (process.env.RUNNER_FIXTURE_URL) return browser = await chromium.launch({ headless: true });
  const profile = join(homedir(), ".auto-apply", PROFILE_DIR); mkdirSync(profile, { recursive: true });
  try {
    browser = await withFocusKept(() => chromium.launchPersistentContext(profile, { channel: "chrome", headless: false, viewport: null, args: ["--window-size=1400,1000", "--disable-blink-features=AutomationControlled"], ignoreDefaultArgs: ["--enable-automation"] }));
    log("using installed Chrome with a persistent profile");
  } catch (e) {
    log("installed Chrome not available, falling back to bundled Chromium:", (e as Error).message.split("\n")[0]);
    browser = await withFocusKept(() => chromium.launch({ headless: false, args: ["--window-size=1400,1000"] }));
  }
  return browser;
}

/** Space submits like a person would: one at a time, at least 90 s apart, and leave a host alone for a while after it flagged us. */
async function paceSubmit(url: string) {
  const host = new URL(url).host;
  const until = hostBackoffUntil.get(host) || 0;
  if (Date.now() < until) { log(`${host} flagged a submit recently; waiting ${Math.ceil((until - Date.now()) / 1000)}s before the next one`); await new Promise((r) => setTimeout(r, until - Date.now())); }
  const wait = lastSubmitAt + SUBMIT_GAP_MS - Date.now();
  if (wait > 0) { log(`pacing: next submit in ${Math.ceil(wait / 1000)}s`); await new Promise((r) => setTimeout(r, wait)); }
}

async function downloadResume(app: Application): Promise<string> {
  const dir = join(tmpdir(), "auto-apply"); mkdirSync(dir, { recursive: true });
  // The uploaded file's name is what the recruiter sees: the person's name, never the company.
  const p = join(dir, resumeFileName(SETTINGS.firstName, SETTINGS.lastName));
  const r = await fetch(`${APP_URL}/api/applications/${app.id}/pdf`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  const bytes = Buffer.from(await r.arrayBuffer());
  // Never upload anything but a real PDF. An error page saved as .pdf is worse than no resume at all.
  if (!r.ok || bytes.subarray(0, 5).toString("latin1") !== "%PDF-" || bytes.length < 5000) {
    throw new Error(`Resume download failed (HTTP ${r.status}, ${bytes.length} bytes, ${r.headers.get("content-type") || "no content type"}); the form was not filled.`);
  }
  writeFileSync(p, bytes);
  return p;
}

const answerOf = (app: Application, q: QuestionState) => q.answer || answerFor(SETTINGS, q.label, q.options, q.type, { jobLocation: app.job?.location })?.value;

// ---- Greenhouse ----------------------------------------------------------

/**
 * Where the Greenhouse form lives. Company careers pages (MongoDB, for one) embed it in an iframe;
 * when that is the case, open the iframe's own URL so the form is a plain page and every selector works.
 */
async function greenhouseRoot(page: Page): Promise<Page> {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (await page.locator("#first_name").isVisible().catch(() => false)) return page;
    const frame = page.frames().find((f) => /greenhouse\.io\/embed\/job_app/.test(f.url()));
    if (frame) {
      const url = frame.url();
      log(`greenhouse form is embedded, opening it directly: ${url.slice(0, 90)}`);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.locator("#first_name").waitFor({ state: "visible", timeout: 30000 });
      return page;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error("Greenhouse form not found: no first-name field on the page and no embedded Greenhouse application frame");
}

async function fillGreenhouse(page: Page, app: Application, notes: string[]) {
  const root = await greenhouseRoot(page);
  const type = async (sel: string, value: string) => { const el = root.locator(sel).first(); if (!(await el.count())) return false; await el.scrollIntoViewIfNeeded(); await el.click(); await el.fill(""); await typeAnswer(el, value); return true; };
  const norm = (t: string) => t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
  const labelOf = async (cb: Locator) => {
    const id = await cb.getAttribute("id");
    return (id && (await root.locator(`label[for="${id}"]`).first().innerText().catch(() => ""))) || (await cb.locator("xpath=ancestor::label[1]").innerText().catch(() => "")) || "";
  };
  const pickOption = async (sel: string, typed: string, re: RegExp) => {
    const el = root.locator(sel).first(); if (!(await el.count())) return false;
    try {
      await el.scrollIntoViewIfNeeded(); await el.click(); await page.waitForTimeout(250);
      if (typed) { await el.fill("").catch(() => {}); await el.pressSequentially(typed, { delay: 30 }); }
      await page.waitForTimeout(typed ? 1400 : 900);
      const opts = root.getByRole("option"); const texts = await opts.allInnerTexts();
      const i = texts.findIndex((t) => re.test(t.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim()));
      if (i < 0) { await page.keyboard.press("Escape"); return false; }
      await opts.nth(i).click(); await page.waitForTimeout(300); return true;
    } catch (e) { if (/not attached|detached/i.test((e as Error).message)) return false; throw e; }
  };
  /** Open a combobox, read every option, and choose with a scoring function. Returns the chosen text. */
  const pickBest = async (sel: string, score: (option: string) => number, min: number, fallback?: RegExp) => {
    const el = root.locator(sel).first(); if (!(await el.count())) return undefined;
    await el.scrollIntoViewIfNeeded(); await el.click(); await page.waitForTimeout(900);
    const opts = root.getByRole("option"); const texts = await opts.allInnerTexts();
    let best = -1, bestScore = min;
    texts.forEach((t, i) => { const sc = score(t); if (sc > bestScore) { bestScore = sc; best = i; } });
    if (best < 0 && fallback) best = texts.findIndex((t) => fallback.test(t));
    if (best < 0) { await page.keyboard.press("Escape"); return undefined; }
    await opts.nth(best).click(); await page.waitForTimeout(300); return texts[best];
  };

  await type("#first_name", SETTINGS.firstName);
  await type("#last_name", SETTINGS.lastName);
  await type("#email", SETTINGS.email);
  const phone = phoneParts(SETTINGS.phone);
  const phoneCountry = SETTINGS.phoneCountry || phone.country || (SETTINGS.workAuthorizedCountries || "").split(",")[0].trim();
  const hasCountry = await root.locator("#country").count();
  if (hasCountry) {
    if (!phoneCountry) notes.push("Phone country unknown: set it on the Answers page");
    else if (!(await pickOption("#country", phoneCountry, new RegExp(`^${phoneCountry}\\b`, "i")))) notes.push(`Could not pick phone country ${phoneCountry}`);
  }
  await type("#phone", hasCountry ? phone.national : phone.digits);
  if (await root.locator("#candidate-location").count() && SETTINGS.location) {
    const city = SETTINGS.location.split(",")[0].trim();
    await type("#candidate-location", city);
    await page.waitForTimeout(1800);
    const opts = root.getByRole("option"); const texts = await opts.allInnerTexts();
    const i = texts.findIndex((t) => t.toLowerCase().includes(city.toLowerCase()));
    if (i >= 0) await opts.nth(i).click(); else notes.push(`Location autocomplete had no match for ${city}`);
  }
  const resumePath = await downloadResume(app);
  await root.locator("input#resume").setInputFiles(resumePath);
  await page.waitForTimeout(2500);
  notes.push("Resume attached");

  for (const q of app.questions) {
    if (q.type === "file") continue;
    // Location and its hidden geo fields were handled by the autocomplete above.
    if (/^(location|longitude|latitude)$/i.test(q.id) || /^location( \(city\))?$/i.test(q.label)) continue;
    const value = answerOf(app, q);
    const baseId = q.id.replace(/\[\]$/, "");
    const sel = `[id="${baseId.replace(/"/g, '\\"')}"]`;
    if (!value) { if (q.required) notes.push(`No answer for required: ${q.label}`); continue; }
    if (q.options?.length) {
      const exact = new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
      // Long lists (schools, countries) only show matches for what is typed, so try typing the value when the bare list has no match.
      const ok = (await pickOption(sel, "", exact)) || (await pickOption(sel, value.slice(0, 40), exact));
      if (!ok) {
        // Checkbox groups ("select all that apply", privacy acknowledgement) render as inputs named question_X[].
        // Tick the box whose label matches the answer, never simply the first one: a sanctions question ticked
        // wrong is worse than one left blank.
        const boxes = root.locator(`input[name="${baseId}[]"]`);
        const n = await boxes.count();
        if (!n) { notes.push(`Could not select "${value}" for ${q.label}`); continue; }
        const wanted = value.split(/\s*\|\s*/).map(norm);
        let hits = 0;
        for (let i = 0; i < n; i++) {
          // Greenhouse re-renders the whole group after a click, so resolve the box fresh for every step and retry once if it detached.
          const cb = () => root.locator(`input[name="${baseId}[]"]`).nth(i);
          const match = wanted.includes(norm(await labelOf(cb())));
          for (let attempt = 0; attempt < 2; attempt++) {
            try { if (match !== (await cb().isChecked())) await cb().click({ force: true }); break; }
            catch (e) { if (attempt === 1 || !/not attached|detached/i.test((e as Error).message)) throw e; await page.waitForTimeout(400); }
          }
          if (match) hits++;
        }
        if (!hits && n === 1) { const cb = boxes.first(); if (!(await cb.isChecked())) await cb.click({ force: true }); hits = 1; }
        if (hits) notes.push(`${q.label.replace(/\s+/g, " ").slice(0, 60)}: ${value}`);
        else notes.push(`Could not select "${value}" for ${q.label}; left blank for you to tick`);
      }
    } else {
      if (!(await type(sel, value))) notes.push(`Field not found: ${q.label}`);
    }
  }

  await fillGreenhouseEducation(root, page, notes, pickOption, pickBest);

  // Voluntary demographic survey: anything still unanswered gets the decline option, and the
  // consent box that Greenhouse requires alongside it is ticked. Both are noted so the user sees it.
  const demo = root.locator("#demographic-section");
  if (await demo.count()) {
    const selects = demo.locator('input[id][role="combobox"], input[id][aria-autocomplete]');
    for (let i = 0; i < await selects.count(); i++) {
      const el = selects.nth(i); const id = await el.getAttribute("id"); if (!id) continue;
      const shell = el.locator("xpath=ancestor::*[contains(@class,'select-shell')][1]");
      const chosen = (await shell.innerText().catch(() => "")).trim();
      if (chosen && !/^select/i.test(chosen)) continue;
      const label = (await root.locator(`label[for="${id}"]`).innerText().catch(() => "")).trim();
      const decline = /decline|prefer not|do not wish|don.t wish/i;
      if (/gender/i.test(label) && SETTINGS.gender && !decline.test(SETTINGS.gender)) {
        const mine = new RegExp(`^${SETTINGS.gender.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (await pickOption(`[id="${id}"]`, "", mine)) { notes.push(`Gender answered as ${SETTINGS.gender}`); continue; }
      }
      if (await pickOption(`[id="${id}"]`, "", decline)) notes.push(`${label || "Demographic question"}: answered with the decline option`);
    }
  }
  // The survey's consent checkbox sits after the section. Tick required consent boxes; leave marketing opt-ins alone.
  const boxes = root.locator('input[type="checkbox"]');
  for (let i = 0; i < await boxes.count(); i++) {
    const cb = boxes.nth(i);
    const id = await cb.getAttribute("id");
    const label = ((id && (await root.locator(`label[for="${id}"]`).innerText().catch(() => ""))) || (await cb.locator("xpath=ancestor::label[1]").innerText().catch(() => "")) || "").trim();
    if (!/consent|acknowledge|agree|i understand|i have read|i confirm/i.test(label) || /marketing|newsletter|alerts|stay up to date|contact me/i.test(label)) continue;
    if (!(await cb.isChecked())) { await cb.check({ force: true }); notes.push(`Ticked: ${label.slice(0, 70)}`); }
  }
}

/**
 * Greenhouse's Education block, found by labels, never by ids (they differ between forms: school--0,
 * start-date-year-0, ...). One row per profile entry, most recent first, adding rows with "Add another".
 * Every step is best-effort and noted; a wrong school is worse than an empty one.
 */
async function fillGreenhouseEducation(root: Page, page: Page, notes: string[], pickOption: (sel: string, typed: string, re: RegExp) => Promise<boolean>, pickBest: (sel: string, score: (o: string) => number, min: number, fallback?: RegExp) => Promise<string | undefined>) {
  const entries = parsedEducation(SETTINGS.education);
  if (!entries.length) return;
  type Kind = "school" | "degree" | "discipline" | "startMonth" | "startYear" | "endMonth" | "endYear";
  await root.evaluate("window.__name = window.__name || function (f) { return f; }");
  const rows = () => root.evaluate(() => {
    const kinds: [RegExp, string][] = [[/^school\b/i, "school"], [/^degree\b/i, "degree"], [/^discipline\b|field of study|^major\b/i, "discipline"], [/start.*month/i, "startMonth"], [/start.*year/i, "startYear"], [/end.*month/i, "endMonth"], [/end.*year/i, "endYear"]];
    const out: Record<string, Record<string, string>> = {};
    document.querySelectorAll<HTMLInputElement>("input").forEach((el) => {
      if (!el.id) return;
      const label = (document.querySelector(`label[for="${el.id}"]`)?.textContent || "").replace(/\s+/g, " ").replace(/\*/g, "").trim();
      const kind = kinds.find(([re]) => re.test(label))?.[1];
      if (!kind) return;
      const idx = /(\d+)\s*$/.exec(el.id)?.[1] ?? "0";
      (out[idx] ||= {})[kind] = el.id;
    });
    return out;
  });
  let table = await rows();
  if (!Object.keys(table).length) return;
  const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (let i = 0; i < Math.min(entries.length, 3); i++) {
    const e = entries[i];
    let row = table[String(i)];
    if (!row) {
      const add = root.getByText(/add another|add education/i).first();
      if (!(await add.count())) break;
      await add.click(); await page.waitForTimeout(700); table = await rows(); row = table[String(i)];
      if (!row) break;
    }
    const id = (k: Kind) => (row[k] ? `[id="${row[k]}"]` : undefined);
    try {
      if (id("school") && e.school) {
        const plain = e.school.replace(/\s*\([^)]*\)/g, "").trim();
        // "Anna University" must not match "Susquehanna University": whole words only, and an exact option name first.
        const exact = new RegExp(`^${esc(plain)}(\\s*\\([^)]*\\))?$`, "i");
        const bounded = new RegExp(`(^|[^\\p{L}])${esc(plain)}(?![\\p{L}])`, "iu");
        let ok = false;
        for (const q of schoolQueries(e.school)) { if ((await pickOption(id("school")!, q, exact)) || (await pickOption(id("school")!, q, bounded))) { ok = true; break; } }
        if (!ok) {
          // The list only shows matches for what is typed, so the escape hatches have to be typed too.
          const alt = (await pickOption(id("school")!, "Other", /^other$/i)) || (await pickOption(id("school")!, "not listed", /not listed/i)) || (await pickOption(id("school")!, "not attend", /not attend/i));
          notes.push(alt ? `School "${e.school}" is not in the form's list; chose its "Other / not listed" option` : `Could not find school "${e.school}" in the list; left blank`);
        }
      }
      if (id("degree")) {
        let ok = false;
        for (const re of degreeOptionPatterns(e.level)) { if (await pickOption(id("degree")!, "", re)) { ok = true; break; } }
        if (!ok && !(await pickOption(id("degree")!, "", /other/i))) notes.push(`Could not pick a degree for "${e.degreeText}"`);
      }
      if (id("discipline")) {
        const chosen = e.discipline ? await pickBest(id("discipline")!, (o) => disciplineScore(o, e.discipline), DISCIPLINE_MIN, /other/i) : await pickBest(id("discipline")!, () => 0, 1, /other/i);
        if (chosen && e.discipline && disciplineScore(chosen, e.discipline) < 1) notes.push(`Discipline "${e.discipline}" mapped to "${chosen}"`);
        if (!chosen) notes.push(`Could not pick a discipline for "${e.discipline || e.degreeText}"`);
      }
      if (id("startMonth") && e.startMonth) await pickOption(id("startMonth")!, "", new RegExp(`^${e.startMonth}$`, "i"));
      if (id("startYear") && e.startYear) await root.locator(id("startYear")!).fill(e.startYear);
      if (id("endMonth") && e.endMonth) await pickOption(id("endMonth")!, "", new RegExp(`^${e.endMonth}$`, "i"));
      if (id("endYear") && e.endYear) await root.locator(id("endYear")!).fill(e.endYear);
      if ((id("endYear") || id("endMonth")) && !e.endYear) notes.push(`${e.school}: end date not in your profile, left for you`);
      notes.push(`Education: ${e.school}, ${e.degreeText}${e.endYear ? `, ${e.endYear}` : ""}`);
    } catch (err) { notes.push(`Education row ${i + 1} (${e.school}): ${(err as Error).message.split("\n")[0].slice(0, 100)}`); }
  }
}

/**
 * Ashby's education block: a "Search schools..." combobox, Degree and Field of Study text inputs,
 * a Still Student box, and "+ Add Education" for more rows. Found by labels and placeholders only.
 */
async function fillAshbyEducation(page: Page, notes: string[]) {
  const entries = parsedEducation(SETTINGS.education);
  const search = page.getByPlaceholder(/search schools/i);
  if (!entries.length || !(await search.count())) return;
  for (let i = 0; i < Math.min(entries.length, 3); i++) {
    const e = entries[i];
    if ((await search.count()) <= i) {
      const add = page.getByText(/add education/i).first();
      if (!(await add.count())) break;
      await add.click(); await page.waitForTimeout(600);
      if ((await search.count()) <= i) break;
    }
    try {
      const box = search.nth(i);
      let ok = false;
      for (const q of schoolQueries(e.school)) {
        await box.click(); await box.fill(""); await box.pressSequentially(q, { delay: 30 }); await page.waitForTimeout(1500);
        const opts = page.getByRole("option"); const texts = await opts.allInnerTexts();
        const plain = e.school.replace(/\s*\([^)]*\)/g, "").trim();
        const bounded = new RegExp(`(^|[^\\p{L}])${plain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu");
        let j = texts.findIndex((t) => t.trim().toLowerCase() === plain.toLowerCase());
        if (j < 0) j = texts.findIndex((t) => bounded.test(t));
        if (j >= 0) { await opts.nth(j).click(); ok = true; break; }
        await page.keyboard.press("Escape");
      }
      if (!ok) notes.push(`Ashby: school "${e.school}" not found in the search; left blank`);
      const degree = page.getByLabel(/^degree/i).nth(i); if (await degree.count()) { await degree.fill(e.degreeText); }
      const field = page.getByLabel(/field of study|major|discipline/i).nth(i); if (await field.count()) { await field.fill(e.discipline || e.degreeText); }
      const still = page.getByLabel(/still (a )?student/i).nth(i); if (await still.count() && e.current && !(await still.isChecked())) await still.check();
      notes.push(`Education: ${e.school}, ${e.degreeText}`);
    } catch (err) { notes.push(`Education row ${i + 1} (${e.school}): ${(err as Error).message.split("\n")[0].slice(0, 100)}`); }
  }
}

/** Statements a form asks the applicant to agree to; a required one is ticked rather than asked about. */
const ACKNOWLEDGEMENT = /acknowledg|certif|i agree|agree to|agreement|consent|i confirm|i understand|accept the|attest|declare|i have read|authori[sz]e/i;

const CODE_INPUTS = 'input[autocomplete="one-time-code"], input[maxlength="1"], input[name*="code" i], input[id*="code" i], input[aria-label*="code" i]';

/** After Submit, Greenhouse may ask for an emailed code before it accepts the application. */
async function codeScreenShown(root: Page) {
  const text = (await root.locator("body").innerText().catch(() => "")).toLowerCase();
  return /verification code was sent|security code|enter the .{0,12}code/.test(text) && (await root.locator(CODE_INPUTS).count()) > 0;
}

async function submitGreenhouse(page: Page): Promise<"submitted" | "code_required"> {
  const root = await greenhouseRoot(page);
  await root.getByRole("button", { name: /submit application/i }).click();
  await page.waitForTimeout(4000);
  if (await codeScreenShown(root)) return "code_required";
  const text = (await root.locator("body").innerText()).toLowerCase();
  if (/thank you|application (has been )?submitted|we have received/i.test(text)) return "submitted";
  if (/flagged as (possible )?spam|unusual (traffic|activity)/i.test(text)) { hostBackoffUntil.set(new URL(page.url()).host, Date.now() + SPAM_BACKOFF_MS); throw new Error("The site flagged the submission as possible spam."); }
  if (/captcha|verify you are human/i.test(text) || (await root.locator("iframe[src*=hcaptcha], iframe[src*=recaptcha]:not([src*=anchor]), iframe[src*=turnstile]").count())) throw new Error("A captcha is shown. Solve it in the window, press Submit there, then use Mark as submitted here.");
  const errors = await root.locator(".field-error, [role=alert], .error").allInnerTexts();
  throw new Error(`No confirmation after submit. ${errors.filter(Boolean).slice(0, 3).join(" | ")}`);
}

/** Type the emailed code into Greenhouse's boxes and confirm. Returns true on the thank-you page. */
async function enterGreenhouseCode(page: Page, code: string): Promise<boolean> {
  const inputs = page.locator(CODE_INPUTS);
  const n = await inputs.count();
  if (n === 0) throw new Error("The code boxes are no longer on the page");
  if (n >= code.length) { for (let i = 0; i < code.length; i++) { await inputs.nth(i).click(); await inputs.nth(i).fill(code[i]); } }
  else { await inputs.first().click(); await inputs.first().fill(""); await inputs.first().pressSequentially(code, { delay: 40 }); }
  await page.waitForTimeout(600);
  const btn = page.getByRole("button", { name: /submit|verify|confirm|continue/i }).last();
  if (await btn.count()) await btn.click();
  await page.waitForTimeout(5000);
  const text = (await page.locator("body").innerText()).toLowerCase();
  return /thank you|application (has been )?submitted|we have received/i.test(text);
}

// ---- Lever / Ashby: generic label-driven fill ------------------------------

/**
 * The resume goes into the field labelled Resume/CV, never the first file input on the page: Ashby puts an
 * "autofill from your resume" dropzone above the form, and a file dropped there is not the application's resume.
 * Confirms the file name shows up afterwards, and falls back to the visible Upload button's file chooser.
 */
async function attachResumeGeneric(page: Page, resumePath: string, notes: string[]) {
  const fileName = resumePath.split("/").pop() || "";
  await page.evaluate("window.__name = window.__name || function (f) { return f; }"); // tsx wraps inner functions in __name
  const tagged = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input[type=file]"));
    if (!inputs.length) return false;
    const score = (f: HTMLInputElement) => {
      const box = f.closest("[data-field-entry-id], fieldset, [class*=field-entry], [class*=field], li, div");
      const label = (box?.querySelector("label, legend, [class*=title]")?.textContent || "") + " " + f.id + " " + (f.getAttribute("name") || "");
      let s = 0;
      if (/resume|\bcv\b|curriculum/i.test(label)) s += 5;
      if (/cover/i.test(label)) s -= 5;
      if (f.closest("[class*=autofill], [class*=auto-fill], [class*=parse]")) s -= 10;
      return s;
    };
    const best = inputs.map((f) => [score(f), f] as const).sort((a, b) => b[0] - a[0])[0][1];
    best.setAttribute("data-aa-resume", "1");
    return true;
  });
  if (!tagged) { notes.push("No file input for the resume on this form"); return; }
  const input = page.locator("input[type=file][data-aa-resume]").first();
  await input.setInputFiles(resumePath);
  // Some forms render the file name in capitals or show a success mark instead; compare loosely.
  const appeared = async () => { for (let i = 0; i < 12; i++) { const t = (await page.locator("body").innerText()).toLowerCase(); if (t.includes(fileName.toLowerCase()) || /resume[\s\S]{0,80}(success|uploaded|attached)/i.test(t)) return true; await page.waitForTimeout(500); } return false; };
  if (await appeared()) { notes.push("Resume attached"); return; }
  // Some uploaders only react to their own button. Use it, answering the file chooser it opens.
  const btn = page.getByRole("button", { name: /upload|attach|choose file|browse/i }).first();
  if (await btn.count()) {
    try {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }), btn.click()]);
      await chooser.setFiles(resumePath);
      if (await appeared()) { notes.push("Resume attached via the upload button"); return; }
    } catch { /* fall through */ }
  }
  notes.push(`Resume upload could not be confirmed on the page (looked for "${fileName}")`);
}

async function discoverAndFillGeneric(page: Page, app: Application, notes: string[]) {
  // Wait for the actual form. Analytics requests can keep the network busy indefinitely.
  await page.waitForLoadState("domcontentloaded");

  await page.locator("form, input[type=file], input[name], textarea").first().waitFor({ timeout: 20000 }).catch(() => { throw new Error("The application form did not appear within 20 seconds; the posting may have closed or need a click to open the form."); });
  const resumePath = await downloadResume(app);
  await attachResumeGeneric(page, resumePath, notes);

  const fields = await discoverLiveFields(page);

  const unanswered: { label: string; required: boolean; type: string; options?: string[] }[] = [];
  /** Plain text fields we typed, re-checked at the end: Lever parses the uploaded resume and rewrites them seconds later. */
  const typedText: { label: string; selector: string; value: string }[] = [];
  for (const f of fields) {
    if (!f.label || f.type === "file") continue;
    const stored = app.questions.find((q) => q.label.toLowerCase() === f.label.toLowerCase());
    const kind = f.type === "group" ? "select" : f.type;
    const value = stored?.answer || answerFor(SETTINGS, f.label, f.options, kind, { jobLocation: app.job?.location })?.value;
    if (!value) {
      if (f.type === "checkbox" && !/\?/.test(f.label)) {
        // A required statement to agree with (arbitration acknowledgement, "I certify that...") gets ticked, as a
        // person would before pressing Submit. An optional opt-in is left alone. A required box that is not an
        // acknowledgement goes back as a question rather than being guessed.
        if (f.required && ACKNOWLEDGEMENT.test(f.label)) {
          try { const el = page.locator(f.selector).first(); if (!(await el.isChecked())) await el.check({ force: true }); notes.push(`Ticked the required acknowledgement: ${f.label.slice(0, 70)}`); }
          catch (e) { notes.push(`Could not tick "${f.label.slice(0, 60)}": ${(e as Error).message.slice(0, 60)}`); unanswered.push({ label: f.label, required: true, type: "checkbox" }); }
          continue;
        }
        if (!f.required) continue;
      }
      unanswered.push({ label: f.label, required: f.required, type: kind, options: f.options });
      continue;
    }
    try {
      if (f.type === "select") await page.locator(f.selector).first().selectOption({ label: value });
      else if (f.type === "checkbox") { const el = page.locator(f.selector).first(); if (!(await el.isChecked())) await el.check({ force: true }); }
      else if (f.type === "buttons") {
        // Segmented buttons (Ashby's Yes/No): click the one whose text is the answer, then confirm it took.
        const btn = page.locator(f.selector).filter({ hasText: new RegExp(`^\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i") }).first();
        if (!(await btn.count())) { notes.push(`Could not find a "${value}" button for ${f.label}`); continue; }
        await btn.scrollIntoViewIfNeeded(); await btn.click(); await page.waitForTimeout(400);
        const pressed = await btn.getAttribute("aria-pressed");
        if (pressed === "false") { await btn.click(); await page.waitForTimeout(400); }
      }
      else if (f.type === "group") {
        // Click the option whose label matches the chosen value.
        const inputs = page.locator(f.selector);
        const n = await inputs.count();
        let hit = false;
        for (let i = 0; i < n && !hit; i++) {
          const el = inputs.nth(i);
          const id = await el.getAttribute("id");
          const text = ((id && (await page.locator(`label[for="${id}"]`).first().textContent().catch(() => ""))) || (await el.locator("xpath=ancestor::label[1]").first().textContent().catch(() => "")) || "").replace(/\s+/g, " ").trim();
          if (text.toLowerCase() === value.toLowerCase()) {
            // Lever and Ashby hide the real radio behind a styled label; clicking the hidden input does nothing,
            // so click the label like a person does, then fall back to the input and finally to a DOM click.
            const label = id ? page.locator(`label[for="${id}"]`).first() : el.locator("xpath=ancestor::label[1]").first();
            if (await label.count()) { await label.scrollIntoViewIfNeeded(); await label.click({ timeout: 5000 }).catch(() => {}); }
            if (!(await el.isChecked())) await el.check({ force: true, timeout: 5000 }).catch(() => {});
            if (!(await el.isChecked())) await el.evaluate("n => n.click()");
            if (!(await el.isChecked())) throw new Error(`"${value}" did not stay selected`);
            hit = true;
          }
        }
        if (!hit) notes.push(`Could not pick "${value}" for ${f.label}`);
      }
      else {
        const el = page.locator(f.selector).first(); await el.scrollIntoViewIfNeeded(); await el.fill("");
        // Location-like fields are usually autocompletes: type the city alone, then take the suggestion that names it.
        const isPlace = /location|city|where (are|do) you/i.test(f.label);
        const typed = isPlace ? value.split(",")[0].trim() : value;
        // Lever's location widget has its own rules (a hidden choice, suggestions that load late): use the routine built for it.
        if (isPlace && (await page.locator("#location-input").count()) && (await el.evaluate("n => n.id")) === "location-input") {
          const fixed = await ensureLeverLocation(page, typed);
          notes.push(fixed ? `${f.label}: chose "${fixed}" from the suggestions` : `${f.label}: Lever did not accept a location; pick one in the window`);
          continue;
        }
        await typeAnswer(el, typed);
        const combobox = (await el.getAttribute("role")) === "combobox" || !!(await el.getAttribute("aria-autocomplete"));
        let picked = isPlace || combobox ? await pickSuggestion(page, typed, isPlace ? 8000 : 1300) : undefined;
        if (!picked && isPlace && combobox) {
          // Ashby's location (and others like it) throw the typed text away unless a suggestion is chosen:
          // take the highlighted one with the keyboard, then check the list closed with a value in place.
          await el.press("ArrowDown").catch(() => {}); await page.waitForTimeout(300); await el.press("Enter").catch(() => {}); await page.waitForTimeout(600);
          const value = (await el.inputValue()).trim();
          if (value && (await el.getAttribute("aria-expanded")) !== "true") picked = value;
        }
        if (picked) notes.push(`${f.label}: chose "${picked}" from the suggestions`);
        else if (isPlace && combobox) {
          notes.push(`${f.label}: no suggestion matched "${typed}"; the site will not keep typed text, so this needs your pick`);
          unanswered.push({ label: f.label, required: f.required, type: "text" });
        }
        else if (isPlace && (await el.inputValue()) !== typed) notes.push(`${f.label}: the field did not keep "${typed}"; check it in the window`);
        else if (!isPlace) typedText.push({ label: f.label, selector: f.selector, value: typed });
      }
    } catch (e) { notes.push(`Could not fill "${f.label}": ${(e as Error).message.slice(0, 80)}`); }
  }
  await fillAshbyEducation(page, notes);
  // Give the board's resume parser time to finish, then put back anything it emptied or replaced.
  await page.waitForTimeout(2500);
  for (const t of typedText) {
    const el = page.locator(t.selector).first();
    const now = await el.inputValue().catch(() => t.value);
    if (now.trim() === t.value.trim()) continue;
    await el.fill(t.value).catch(() => {});
    if ((await el.inputValue().catch(() => "")).trim() === t.value.trim()) notes.push(`${t.label}: re-entered after the form ${now.trim() ? `changed it to "${now.trim().slice(0, 40)}"` : "cleared it"}`);
    else notes.push(`${t.label}: the form keeps clearing it; check it in the window`);
  }
  // Education rows are filled above; do not report their fields as unanswered.
  const eduLabel = /search schools|^degree$|field of study|still (a )?student/i;
  // Optional fields with no known answer are left blank, as a person would: Twitter, pronouns, "anything
  // else". Only required ones come back as questions.
  const stillOpen = unanswered.filter((u) => !eduLabel.test(u.label) && u.required);
  if (stillOpen.length) {
    notes.push(`${stillOpen.length} field(s) need your answer: ${stillOpen.map((u) => u.label).join("; ")}`);
    await report(app.id, { questions: stillOpen });
  }
}

/** The site rejected the submit and named the fields; each becomes a question for the user. */
class CorrectionsError extends Error {
  constructor(public fields: string[], extra: string[]) { super(`The form reported corrections: ${[...fields, ...extra].join("; ") || "see the window"}.`); }
}

async function submitGeneric(page: Page) {
  await dismissCookieBanner(page);
  const btn = page.getByRole("button", { name: /submit( application)?|apply/i }).last();
  await btn.scrollIntoViewIfNeeded(); await page.waitForTimeout(jitter(800, 2000));
  await btn.hover(); await page.waitForTimeout(jitter(200, 600));
  await btn.click();
  await page.getByText(/thank(s| you) for (applying|your application)|application (has been |was |is )?(successfully )?(submitted|received)|we(['’]ve| have)? received your application|needs corrections|missing entry for required field/i).first()
    .waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const text = (await page.evaluate(() => document.body.innerText)).toLowerCase();

  const corrections = [...text.matchAll(/missing entry for required field:\s*([^\n]+)/gi)].map((m) => m[1].trim());
  if (/needs corrections|could not read this file/i.test(text) || corrections.length) {
    const fileProblem = /could not read this file/i.test(text) ? ["Resume upload was rejected; re-attach it in the window"] : [];
    throw new CorrectionsError(corrections, fileProblem);
  }
  if (/flagged as (possible )?spam|couldn'?t submit your application|unusual (traffic|activity)/i.test(text)) {
    hostBackoffUntil.set(new URL(page.url()).host, Date.now() + SPAM_BACKOFF_MS);
    throw new Error("The site flagged the submission as possible spam. The form is still filled in the window: wait a few minutes, then press Submit there yourself, and use Mark as submitted here. The runner will not retry this host for a while.");
  }
  if (/captcha|robot|verify you are human/i.test(text) || (await page.locator("iframe[src*=hcaptcha], iframe[src*=recaptcha], iframe[src*=turnstile]").count())) throw new Error("A captcha is shown. Solve it in the window, press Submit there, then use Mark as submitted here.");
  if (/thank(s| you) for (applying|your application)|application (has been |was |is )?(successfully )?(submitted|received)|we(['’]ve| have)? received your application/i.test(text)) return true;
  throw new Error("No confirmation text after submit");
}

/**
 * Job boards show their own cookie banner (Lever: "... uses cookies. DISMISS"). It is not ours, it can sit
 * over the Submit button, and nobody needs to see it: close it with the site's own button.
 */
async function dismissCookieBanner(page: Page) {
  const button = page.getByRole("button", { name: /^(dismiss|accept( all)?( cookies)?|got it|i agree|agree|ok(ay)?|allow all)$/i })
    .filter({ visible: true }).first();
  if (await button.count().catch(() => 0)) await button.click({ timeout: 3000 }).catch(() => {});
}

// ---- Orchestration ----------------------------------------------------------

async function fill(app: Application) {
  const notes: string[] = [];
  await report(app.id, { status: "filling", notes: ["Runner picked up the application"] });
  let opened: Page | undefined;
  try {
    const b = await getBrowser();
    const page = await withFocusKept(() => b.newPage({ viewport: { width: 1380, height: 940 } }));
    opened = page;
    await withFocusKept(() => page.goto(app.job!.applyUrl.replace(/#app$/, ""), { waitUntil: "domcontentloaded" }));
    await dismissCookieBanner(page);
    if (app.job!.board === "greenhouse") await fillGreenhouse(page, app, notes);
    else await discoverAndFillGeneric(page, app, notes);
    // Lever's cookie notice appears late and sits over the Submit button; close it before the screenshot too.
    await dismissCookieBanner(page);
    const shot = await page.screenshot({ fullPage: true });
    live.set(app.id, { page, app, filledAt: Date.now() });
    const checkedApproval = !DRY_RUN && app.autoSubmitApproval && app.status === "approved" &&
      notes.some((n) => n.startsWith("Resume attached")) &&
      !notes.some((n) => /could not|check it|needs your|acknowledgement/i.test(n))
      ? app.autoSubmitApproval : undefined;
    const result = await report(app.id, { status: "filled", checkedApproval, notes, screenshotBase64: shot?.toString("base64") });
    log(`filled ${app.id} (${app.job!.company}), ${result.application.status}`);
    return result.application.status === "submit_requested";
  } catch (e) {
    const shot = await opened?.screenshot({ fullPage: true }).catch(() => null);
    // Playwright appends a wall of "=== logs ===" to timeout errors; the first line is the message.
    await report(app.id, { status: "failed", error: `Runner: ${(e as Error).message.split("\n")[0].slice(0, 200)}`, notes, screenshotBase64: shot?.toString("base64") });
    log(`fill failed ${app.id}:`, (e as Error).message);
  }
}

async function submit(app: Application) {
  let entry = live.get(app.id);
  if (!entry) {
    log(`no open tab for ${app.id}, refilling before submit`);
    await fill(app);
    entry = live.get(app.id);
    if (!entry) return;
  }
  try {
    // A location typed but never chosen from Lever's list reads as empty: repair it before checking, rather than hand it back.
    if (!(await leverLocationPicked(entry.page)) && SETTINGS.location) {
      const fixed = await ensureLeverLocation(entry.page, SETTINGS.location.split(",")[0].trim());
      log(fixed ? `repaired location for ${app.id}: "${fixed}"` : `could not repair location for ${app.id}`);
    }
    // A person checks the form before pressing Submit; so does the runner. Empty required fields go back to the user as questions.
    const missing = await findEmptyRequiredLive(entry.page);
    if (missing.length) {
      const known = new Set(app.questions.map((q) => q.label.toLowerCase()));
      const fresh = missing.filter((m) => !known.has(m.toLowerCase()));
      await report(app.id, { status: "filled", error: `${missing.length} required field${missing.length > 1 ? "s are" : " is"} still empty: ${missing.join("; ")}. Answer them here and press Submit again.`, notes: [`Pre-submit check: empty required fields: ${missing.join("; ")}`], questions: fresh.map((label) => ({ label, required: true, type: "text" })) });
      log(`not submitting ${app.id}: empty required fields: ${missing.join("; ")}`);
      return;
    }
    if (DRY_RUN) {
      await report(app.id, { status: "filled", error: "Test runner: Submit was not pressed (dry run). The filled form stays open in the window.", notes: ["Dry run: Submit skipped"] });
      log(`DRY RUN: not submitting ${app.id} (${app.job!.company})`);
      return;
    }
    const outcome = app.job!.board === "greenhouse" ? await submitGreenhouse(entry.page) : (await submitGeneric(entry.page)) ? "submitted" : "failed";
    const shot = await entry.page.screenshot({ fullPage: true }).catch(() => undefined);
    if (outcome === "code_required") {
      await report(app.id, { status: "code_required", notes: ["Greenhouse asked for the emailed verification code"], screenshotBase64: shot?.toString("base64") });
      log(`code required for ${app.id}, waiting for the user to type it in the app`);
      return;
    }
    await report(app.id, { status: outcome, notes: ["Submitted by runner after your approval"], screenshotBase64: shot?.toString("base64") });
    log(`submitted ${app.id}`);
    await entry.page.close(); live.delete(app.id);
  } catch (e) {
    const msg = (e as Error).message;
    if (/has been closed/i.test(msg)) {
      live.delete(app.id);
      await report(app.id, { status: "filled", error: "The form tab was closed. If you submitted it yourself, use Mark as submitted; otherwise press Submit again and the runner refills the form.", notes: ["Submit attempt: the browser tab was closed"] });
      log(`tab closed for ${app.id}`);
      return;
    }
    if (/flagged the submission/i.test(msg)) {
      // Do not hand this to the user yet: close the tab, wait out the host's cooldown, refill from a fresh page and try again.
      const n = (flagRetries.get(app.id) || 0) + 1; flagRetries.set(app.id, n);
      await entry.page.close().catch(() => {}); live.delete(app.id);
      if (n <= MAX_FLAG_RETRIES) {
        await report(app.id, { notes: [`Submit flagged as possible spam; retrying automatically in ${Math.round(SPAM_BACKOFF_MS / 60000)} minutes from a fresh page (attempt ${n} of ${MAX_FLAG_RETRIES})`] });
        log(`spam flag for ${app.id}, automatic retry ${n}/${MAX_FLAG_RETRIES} after backoff`);
        return; // status stays submit_requested; the poll loop paces and retries
      }
      await report(app.id, { status: "filled", error: "The site flagged this submission as possible spam twice, even from a fresh page. The form is refilled and open in the window: press Submit there when convenient, then Mark as submitted here.", notes: ["Submit flagged twice; handed over"] });
      log(`spam flag for ${app.id} persisted after ${MAX_FLAG_RETRIES} retries; handed to the user`);
      return;
    }
    if (e instanceof CorrectionsError && e.fields.length) {
      // Hand the named fields back as questions so the app shows "needs your details" instead of offering Submit again.
      const known = new Set(app.questions.map((q) => q.label.toLowerCase()));
      await report(app.id, {
        status: "filled",
        error: `The site would not accept the form: ${e.fields.join("; ")}. Answer these here and press Submit again.`,
        notes: [`Submit attempt: site asked for corrections: ${e.fields.join("; ").slice(0, 160)}`],
        questions: e.fields.filter((l) => !known.has(l.toLowerCase())).map((label) => ({ label, required: true, type: "text" })),
      });
      log(`submit rejected for ${app.id}; corrections: ${e.fields.join("; ")}`);
      return;
    }
    await report(app.id, { status: "filled", error: msg.slice(0, 220), notes: [`Submit attempt: ${msg.slice(0, 160)}`] });
    log(`submit needs attention ${app.id}:`, msg);
  }
}

async function enterCode(app: Application) {
  const entry = live.get(app.id);
  if (!entry) {
    await report(app.id, { status: "filled", notes: ["The form tab was lost before the code arrived. Press Submit again; a new code will be sent."], error: "Runner restarted; press Submit again." });
    return;
  }
  try {
    const ok = await enterGreenhouseCode(entry.page, app.verificationCode!);
    const shot = await entry.page.screenshot({ fullPage: true });
    if (ok) {
      await report(app.id, { status: "submitted", notes: ["Verification code accepted, application submitted"], screenshotBase64: shot?.toString("base64") });
      log(`submitted ${app.id} after code`);
      await entry.page.close(); live.delete(app.id);
    } else {
      await report(app.id, { status: "code_required", error: "Greenhouse did not accept that code. Check the newest email and try again.", notes: ["Code rejected"], screenshotBase64: shot?.toString("base64") });
      log(`code rejected for ${app.id}`);
    }
  } catch (e) {
    await report(app.id, { status: "code_required", error: `Could not enter the code: ${(e as Error).message.slice(0, 120)}`, notes: [`Code entry: ${(e as Error).message}`] });
  }
}

async function loop() {
  log(`runner online, polling ${APP_URL}`);
  for (;;) {
    let pollNow = false;
    try {
      const { work, settings } = (await api("/next")) as { work: Application[]; settings: Settings };
      if (DRY_RUN && !dryRunAnnounced) { dryRunAnnounced = true; log("DRY RUN: forms are filled but never submitted"); }
      SETTINGS = settings;
      for (const app of work) {
        if (process.env.RUNNER_FIXTURE_URL && (app.id !== "mock" || app.job?.applyUrl !== process.env.RUNNER_FIXTURE_URL)) continue;
        if (inFlight.has(app.id)) continue;
        inFlight.add(app.id);
        try {
          if (app.status === "approved") {
            // Approved again while its form is open (the resume or answers changed): start over with a fresh form.
            const stale = live.get(app.id);
            if (stale) { await stale.page.close().catch(() => {}); live.delete(app.id); log(`refilling ${app.id}: the application changed after it was filled`); }
            if (await fill(app)) { pollNow = true; break; }
          }
          else if (app.status === "submit_requested") { await paceSubmit(app.job!.applyUrl); await submit(app); lastSubmitAt = Date.now(); }
          else if (app.status === "code_required" && app.verificationCode) await enterCode(app);
        } finally { inFlight.delete(app.id); }
      }
    } catch (e) { log("poll error:", (e as Error).message); }
    if (!pollNow) await new Promise((r) => setTimeout(r, POLL_MS));
  }
}
loop();
