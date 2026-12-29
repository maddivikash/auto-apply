import { referralEmailKeys } from "./referral";
import { randomInt } from "node:crypto";
/**
 * JSON document store behind the app's state (applications, profile, settings, notifications, runner tokens).
 *
 * Backends, picked by environment:
 *   - Turso (libSQL over its HTTP API, no SDK) when TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set.
 *     Reads and writes are plain SQL on one table and cost nothing on the free plan at this scale.
 *   - Vercel Blob when only BLOB_READ_WRITE_TOKEN is set. Every list() and put() is a billed
 *     "advanced operation" (2K/month on Hobby), so reads go straight to the blob URL and list() is
 *     used only for prefix listings. Fine for files, too expensive for polled state.
 *   - Local filesystem (.data/) for development without either.
 * Files (PDFs, screenshots) always live in Blob; see store.ts.
 */
import { put, list, del } from "@vercel/blob";
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";

export type Backend = "turso" | "blob" | "fs";
export const backend = (): Backend => (process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN ? "turso" : process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "fs");

// ---- Turso ------------------------------------------------------------------
type HranaValue = { type: "text"; value: string } | { type: "null" } | { type: "integer"; value: string } | { type: "float"; value: number };
type Stmt = { sql: string; args?: HranaValue[] };
let tableReady: Promise<void> | null = null;

async function turso(stmts: Stmt[], retried = false): Promise<HranaValue[][][]> {
  const url = process.env.TURSO_DATABASE_URL!.replace(/^libsql:\/\//, "https://").replace(/\/$/, "");
  const t0 = Date.now();
  const r = await fetch(`${url}/v2/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TURSO_AUTH_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [...stmts.map((stmt) => ({ type: "execute", stmt })), { type: "close" }] }),
    cache: "no-store"
  });
  if (!r.ok) throw new Error(`Turso ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const data = (await r.json()) as { results: Array<{ type: string; error?: { message: string }; response?: { result?: { rows: HranaValue[][] } } }> };
  const ms = Date.now() - t0;
  if (ms > 300) console.warn(`turso slow ${ms}ms: ${stmts.map((s) => `${s.sql.slice(0, 40)} [${s.args?.[0] && "value" in s.args[0] ? String(s.args[0].value).slice(0, 60) : ""}]`).join("; ")}`);
  // The tables exist in every real deployment; create them only when a query says they are missing,
  // instead of spending a round trip on CREATE TABLE before the first query of every cold instance.
  if (!retried && data.results.some((res) => res.type === "error" && /no such table/i.test(res.error?.message || ""))) {
    tableReady = null; await ensureTable();
    return turso(stmts, true);
  }
  return data.results.slice(0, stmts.length).map((res) => {
    if (res.type === "error") throw new Error(`Turso: ${res.error?.message}`);
    return res.response?.result?.rows ?? [];
  });
}
/**
 * Bounds for "every path under prefix" as a range on the primary key, so SQLite walks the index
 * instead of scanning the whole table the way LIKE 'prefix%' does.
 */
const prefixRange = (prefix: string): [HranaValue, HranaValue] => [arg(prefix), arg(prefix + "\uffff")];
const text = (v: HranaValue) => (v.type === "text" ? v.value : v.type === "null" ? "" : String(v.value));
const arg = (value: string): HranaValue => ({ type: "text", value });

function ensureTable() {
  tableReady ??= turso([
    { sql: "CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, body TEXT NOT NULL, updated_at TEXT NOT NULL)" },
    { sql: "CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, content_type TEXT NOT NULL, body_b64 TEXT NOT NULL, updated_at TEXT NOT NULL)" }
  ]).then(() => undefined);
  return tableReady;
}

// ---- Blob -------------------------------------------------------------------
let blobBase: Promise<string> | null = null;
/** Store host, discovered once per process so reads never need list(). */
function blobBaseUrl(): Promise<string> {
  blobBase ??= (async () => {
    if (process.env.BLOB_BASE_URL) return process.env.BLOB_BASE_URL.replace(/\/$/, "");
    const { blobs } = await list({ limit: 1 });
    if (!blobs.length) return "";
    const u = new URL(blobs[0].url);
    return `${u.protocol}//${u.host}`;
  })();
  return blobBase;
}

// ---- FS ---------------------------------------------------------------------
const LOCAL_DIR = join(process.cwd(), ".data");

// ---- API --------------------------------------------------------------------
export async function getDoc<T>(path: string): Promise<T | null> {
  switch (backend()) {
    case "turso": {
      const [rows] = await turso([{ sql: "SELECT body FROM docs WHERE path = ?", args: [arg(path)] }]);
      return rows[0] ? (JSON.parse(text(rows[0][0])) as T) : null;
    }
    case "blob": {
      const base = await blobBaseUrl();
      if (!base) return null;
      const r = await fetch(`${base}/${path}?t=${Date.now()}`, { cache: "no-store" });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Blob read ${r.status} for ${path}`);
      return (await r.json()) as T;
    }
    default: {
      const p = join(LOCAL_DIR, path);
      return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : null;
    }
  }
}

export async function putDoc(path: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value, null, 2);
  switch (backend()) {
    case "turso":
      await turso([{ sql: "INSERT INTO docs (path, body, updated_at) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at", args: [arg(path), arg(body), arg(new Date().toISOString())] }]);
      return;
    case "blob":
      await put(path, body, { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 0 });
      return;
    default: {
      const p = join(LOCAL_DIR, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body);
    }
  }
}

/** Every document whose path starts with prefix (a "folder"). */
export async function listDocs<T>(prefix: string): Promise<T[]> {
  switch (backend()) {
    case "turso": {
      const [rows] = await turso([{ sql: "SELECT body FROM docs WHERE path >= ? AND path < ?", args: prefixRange(prefix) }]);
      return rows.map((r) => JSON.parse(text(r[0])) as T);
    }
    case "blob": {
      const docs: T[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 500 });
        const batch = await Promise.all(page.blobs.filter(b => b.pathname.endsWith(".json")).map(async b =>
          (await fetch(`${b.url}?t=${Date.now()}`, { cache: "no-store" })).json() as Promise<T>));
        docs.push(...batch);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return docs;
    }
    default: {
      const dir = join(LOCAL_DIR, prefix);
      if (!existsSync(dir)) return [];
      return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as T);
    }
  }
}

/** Paths under a prefix, for migrations. Blob only lists .json objects. */
export async function listDocPaths(prefix: string): Promise<string[]> {
  switch (backend()) {
    case "turso": {
      const [rows] = await turso([{ sql: "SELECT path FROM docs WHERE path >= ? AND path < ?", args: prefixRange(prefix) }]);
      return rows.map((r) => text(r[0]));
    }
    case "blob": {
      const paths: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 500 });
        paths.push(...page.blobs.filter(b => b.pathname.endsWith(".json")).map(b => b.pathname));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return paths;
    }
    default: {
      const dir = join(LOCAL_DIR, prefix);
      return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => `${prefix}${f}`) : [];
    }
  }
}

export type DocMeta = { path: string; updatedAt: string; fields: Record<string, string | null> };

/**
 * Path, last-write time and a few top-level JSON fields for every document under a prefix, without
 * shipping whole bodies. Used by the admin page, which needs one row per document across all users.
 * `fields` are top-level keys (e.g. "status", "createdAt"); on Turso they are read with json_extract.
 */
export async function scanDocs(prefix: string, fields: string[]): Promise<DocMeta[]> {
  const safe = fields.filter((f) => /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/.test(f));
  switch (backend()) {
    case "turso": {
      const extracts = safe.map((f) => `json_extract(body, '$.${f}')`).join(", ");
      const [rows] = await turso([{ sql: `SELECT path, updated_at${safe.length ? `, ${extracts}` : ""} FROM docs WHERE path >= ? AND path < ?`, args: prefixRange(prefix) }]);
      return rows.map((r) => ({
        path: text(r[0]),
        updatedAt: text(r[1]),
        fields: Object.fromEntries(safe.map((f, i) => [f, r[i + 2] && r[i + 2].type !== "null" ? text(r[i + 2]) : null]))
      }));
    }
    default: {
      // Blob and fs: list, then read each document. Fine for development-scale data.
      const paths = await listDocPaths(prefix);
      return Promise.all(paths.map(async (path) => {
        const doc = (await getDoc<Record<string, unknown>>(path)) ?? {};
        return { path, updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : "", fields: Object.fromEntries(safe.map((f) => [f, doc[f] == null ? null : String(doc[f])])) };
      }));
    }
  }
}

export async function delDoc(path: string): Promise<void> {
  switch (backend()) {
    case "turso":
      await turso([{ sql: "DELETE FROM docs WHERE path = ?", args: [arg(path)] }]);
      return;
    case "blob": {
      const base = await blobBaseUrl();
      if (base) await del(`${base}/${path}`);
      return;
    }
    default: {
      const p = join(LOCAL_DIR, path); if (existsSync(p)) unlinkSync(p);
    }
  }
}

// ---- files (Turso and fs only; the Blob backend keeps files in Blob, see store.ts) -------------
export async function putFile(path: string, data: Buffer, contentType: string): Promise<void> {
  if (backend() === "turso") {
    await turso([{ sql: "INSERT INTO files (path, content_type, body_b64, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET content_type = excluded.content_type, body_b64 = excluded.body_b64, updated_at = excluded.updated_at", args: [arg(path), arg(contentType), arg(data.toString("base64")), arg(new Date().toISOString())] }]);
    return;
  }
  const p = join(LOCAL_DIR, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data);
}

export async function getFile(path: string): Promise<{ data: Uint8Array; contentType: string } | null> {
  if (backend() === "turso") {
    const [rows] = await turso([{ sql: "SELECT content_type, body_b64 FROM files WHERE path = ?", args: [arg(path)] }]);
    return rows[0] ? { contentType: text(rows[0][0]), data: new Uint8Array(Buffer.from(text(rows[0][1]), "base64")) } : null;
  }
  const p = join(LOCAL_DIR, path);
  return existsSync(p) ? { contentType: path.endsWith(".pdf") ? "application/pdf" : "image/png", data: new Uint8Array(readFileSync(p)) } : null;
}

/** Remove every saved version, including superseded PDFs no longer referenced by a variant. */
export async function eraseResumeFiles(uid: string, ids: Set<string> | "all") {
  if (!/^[\w-]+$/.test(uid)) throw new Error("Invalid account");
  const prefix = `users/${uid}/resumes/`;
  const selected = (path: string) => {
    if (!path.startsWith(prefix) || !path.endsWith(".pdf")) return false;
    if (ids === "all") return true;
    const base = path.slice(prefix.length, -4);
    return ids.has(base) || ids.has(base.replace(/-full$/, "")) ||
      ids.has(base.replace(/-(?:full|tailored)-[a-z0-9]+$/, ""));
  };
  if (backend() === "turso") {
    const [rows] = await turso([{ sql: "SELECT path FROM files WHERE path >= ? AND path < ?", args: prefixRange(prefix) }]);
    const paths = rows.map(r => text(r[0])).filter(selected);
    for (let i = 0; i < paths.length; i += 80) {
      const args = paths.slice(i, i + 80).map(path => arg(path));
      await turso([{ sql: `DELETE FROM files WHERE path IN (${args.map(() => "?").join(",")})`, args }]);
    }
  } else if (backend() === "blob") {
    let cursor: string | undefined;
    const urls: string[] = [];
    do {
      const page = await list({ prefix, cursor, limit: 500 });
      urls.push(...page.blobs.filter(b => selected(b.pathname)).map(b => b.url));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    for (let i = 0; i < urls.length; i += 100) await del(urls.slice(i, i + 100));
  } else {
    const dir = join(LOCAL_DIR, prefix);
    if (existsSync(dir)) for (const file of readdirSync(dir)) {
      if (selected(prefix + file)) unlinkSync(join(dir, file));
    }
  }
}

/** Erase only the authenticated user's namespace and indexes pointing to it. */
export async function eraseAccountData(uid: string, verifiedEmails: string[]) {
  if (!/^[\w-]+$/.test(uid)) throw new Error("Invalid account");
  const prefix = `users/${uid}/`;
  const active = await scanDocs(prefix + "applications/", ["status"]);
  if (active.some(a => ["queued","fetching","tailoring","rendering","filling","submit_requested"].includes(a.fields.status || "") &&
      Date.now() - Date.parse(a.updatedAt) < 360000)) return false;

  // Preserve only keyed email markers for abuse prevention, including pre-rollout accounts.
  if (backend() === "turso" && verifiedEmails.length) await registerSignup(uid, verifiedEmails);

  for (const root of ["runner-tokens/", "api-keys/", "runner-links/"]) {
    for (const { path, fields } of await scanDocs(root, ["userId", "code"])) {
      if (fields.userId !== uid) continue;
      if (root === "runner-links/" && fields.code && /^[A-Z0-9]+$/.test(fields.code)) {
        const key = `runner-link-codes/${fields.code}.json`;
        const link = await getDoc<{ secret: string }>(key);
        if (link && path === root + link.secret + ".json") await delDoc(key);
      }
      await delDoc(path);
    }
  }
  const emails = new Set(verifiedEmails.map(e => e.trim().toLowerCase()).filter(Boolean));
  if (emails.size) for (const entry of await scanDocs("sprint-requests/", ["email"])) {
    if (emails.has(entry.fields.email?.trim().toLowerCase() || "")) await delDoc(entry.path);
  }
  if (backend() === "turso") {
    await turso([referralTable, { sql: "DELETE FROM referral_codes WHERE uid = ?", args: [arg(uid)] }]);
    await turso(["files", "docs"].map(table => ({
      sql: `DELETE FROM ${table} WHERE path >= ? AND path < ?`, args: prefixRange(prefix)
    })));
  } else if (backend() === "blob") {
    const urls: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 500 });
      urls.push(...page.blobs.map(b => b.url));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    for (let i = 0; i < urls.length; i += 100) await del(urls.slice(i, i + 100));
  } else {
    rmSync(join(LOCAL_DIR, prefix), { recursive: true, force: true });
  }
  return true;
}

import { FREE_APPLICATIONS } from "./plans";
import { renameSync } from "node:fs";

// Each receipt stores the cumulative ceiling. Grandfather usage above the trial
// so an existing user always gets all 100 applications from their first purchase.
function quota(uid: string) {
  const root = `users/${uid}/`;
  const args = [...["applications/", "spent/", "receipts/"].flatMap(p => prefixRange(root + p)), arg(JSON.stringify(uid)), arg(JSON.stringify(uid))];
  const sql = `WITH balance AS (SELECT
    (SELECT count(*) FROM docs WHERE path >= ? AND path < ? AND
      (json_extract(body,'$.status')='submitted' OR json_extract(body,'$.submittedAt') IS NOT NULL) AND coalesce(json_extract(body,'$.source'),'') != 'mcp') +
    (SELECT count(*) FROM docs WHERE path >= ? AND path < ? AND json_extract(body,'$.submitted')=1) AS used,
    coalesce((SELECT max(cast(body as integer)) FROM docs WHERE path >= ? AND path < ?), ${FREE_APPLICATIONS}) +
    10 * (SELECT count(*) FROM docs WHERE path >= 'referrals/claims/' AND path < 'referrals/claims/\uffff' AND body = ?) AS cap,
    10 * (SELECT count(*) FROM docs WHERE path >= 'referrals/claims/' AND path < 'referrals/claims/\uffff' AND body = ?) AS bonus)`;
  return { root, args, sql };
}

export async function grantPurchase(uid: string, session: string) {
  if (backend() !== "turso") throw new Error("Payments require Turso");
  const { root, args, sql } = quota(uid);
  await turso([{ sql: sql + ` INSERT OR IGNORE INTO docs(path,body,updated_at)
    SELECT ?, cast(max(used, cap) + 100 - bonus as text), datetime('now') FROM balance`,
    args: [...args, arg(root + "receipts/" + session)] }]);
}

const referralTable = { sql: "CREATE TABLE IF NOT EXISTS referral_codes (uid TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)" };

export async function shortReferralCode(uid: string): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = String(randomInt(100000000)).padStart(8, "0");
    const [, , rows] = await turso([
      referralTable,
      { sql: "INSERT OR IGNORE INTO referral_codes(uid, code) VALUES (?, ?)", args: [arg(uid), arg(candidate)] },
      { sql: "SELECT code FROM referral_codes WHERE uid = ?", args: [arg(uid)] },
    ]);
    if (rows.length) return text(rows[0][0]);
  }
  throw new Error("Could not allocate a referral code");
}

export async function referralOwner(code: string): Promise<string | null> {
  if (backend() !== "turso") return null;
  const [, rows] = await turso([referralTable, { sql: "SELECT uid FROM referral_codes WHERE code = ?", args: [arg(code)] }]);
  return rows.length ? text(rows[0][0]) : null;
}

export const signupMarker = (uid: string) => `users/${uid}/signup-recorded.json`;

/** Claim and notification share one SQLite statement with the first-signup check.
 * Legacy claims remain authoritative. Only a new claim triggers an email. */
export async function registerSignup(uid: string, verifiedEmails: string[], inviter?: string) {
  if (backend() !== "turso" || !/^[\w-]+$/.test(uid)) return false;
  const identities = referralEmailKeys(verifiedEmails);
  if (!identities.length) return false;
  const markers = [...identities, signupMarker(uid)];
  const claim = "referrals/claims/" + uid;
  const now = new Date().toISOString();
  const entries = markers.map(path => ({ path, body: "true", marker: 1 }));
  if (inviter && inviter !== uid && /^[\w-]+$/.test(inviter)) {
    const note = { id: "referral-" + uid, userId: inviter, createdAt: now, kind: "info", title: "You earned 10 extra applications", body: "A friend joined using your invite. Your 10 additional applications are ready to use.", read: false };
    entries.push({ path: claim, body: JSON.stringify(inviter), marker: 0 },
      { path: `users/${inviter}/notifications/${note.id}.json`, body: JSON.stringify(note), marker: 0 });
  }
  const [rows] = await turso([{ sql: `WITH eligible AS MATERIALIZED (
      SELECT NOT EXISTS (SELECT 1 FROM docs WHERE path IN (SELECT value FROM json_each(?))) AS fresh
    )
    INSERT OR IGNORE INTO docs(path,body,updated_at)
    SELECT json_extract(value,'$.path'), json_extract(value,'$.body'), ?
    FROM json_each(?), eligible WHERE json_extract(value,'$.marker')=1 OR eligible.fresh
    RETURNING path`, args: [arg(JSON.stringify([...markers, claim])), arg(now), arg(JSON.stringify(entries))] }]);
  return rows.some(row => text(row[0]) === claim);
}

export async function applicationBalance(uid: string) {
  const { root, args, sql } = quota(uid);
  if (backend() === "turso") {
    const [rows] = await turso([{ sql: sql + " SELECT used, cap, bonus FROM balance", args }]);
    return { used: Number(text(rows[0][0])), cap: Number(text(rows[0][1])), referralCredits: Number(text(rows[0][2])) };
  }
  const apps = await listDocs<{status:string; submittedAt?:string; source?:string}>(root + "applications/");
  const spent = await listDocs<{submitted?:boolean}>(root + "spent/");
  return { used: apps.filter(a => a.source !== "mcp" && (a.status === "submitted" || a.submittedAt)).length +
    spent.filter(a => a.submitted).length, cap: FREE_APPLICATIONS, referralCredits: 0 };
}

export async function automationPaused(uid: string) {
  const { used, cap } = await applicationBalance(uid);
  return used >= cap;
}

export async function trialExhausted(uid: string) {
  const { used, cap } = await applicationBalance(uid);
  return used >= cap && cap === FREE_APPLICATIONS;
}

export async function hasPro(uid: string) {
  const { used, cap } = await applicationBalance(uid);
  return cap > FREE_APPLICATIONS && used < cap;
}

// Only dispatch a final submission when an allowance is available. A short
// lease protects against competing polls without charging for work in progress.
export async function claimSubmission(uid: string, id: string, status: "submit_requested" | "code_required") {
  const { root, args, sql } = quota(uid);
  const prefix = root + "applications/";
  const path = prefix + id + ".json";
  const now = Math.floor(Date.now()/1000);
  if (backend() === "turso") {
    const [rows] = await turso([{ sql: sql + ` UPDATE docs SET body=json_set(body,'$.submitLease',unixepoch()+600)
      WHERE path=? AND json_extract(body,'$.status')=? AND json_extract(body,'$.submittedAt') IS NULL
      AND coalesce(json_extract(body,'$.submitLease'),0) <= unixepoch()
      AND (SELECT used + (SELECT count(*) FROM docs WHERE path >= ? AND path < ?
        AND json_extract(body,'$.submitLease') > unixepoch() AND json_extract(body,'$.status') != 'submitted') < cap FROM balance)
      RETURNING path`, args:[...args,arg(path),arg(status), ...prefixRange(prefix)] }]);
    return rows.length === 1;
  }
  if (backend() !== "fs" || process.env.NODE_ENV === "production") return false;
  const { used, cap } = await applicationBalance(uid);
  const dir = join(LOCAL_DIR,prefix);
  const apps = readdirSync(dir).filter(f => f.endsWith(".json")).map(f => JSON.parse(readFileSync(join(dir,f),"utf8")));
  const app = apps.find(a => a.id === id && a.status === status);
  if (!app || app.submitLease > now || used + apps.filter(a => a.status !== "submitted" && a.submitLease > now).length >= cap) return false;
  writeFileSync(join(LOCAL_DIR,path),JSON.stringify({...app,submitLease:now+600}));
  return true;
}

export async function insertApplications(uid: string, apps: {id:string; userId:string}[]) {
  if (!apps.length) return true;
  if (apps.some(a => a.userId !== uid)) throw new Error("Account mismatch");
  const { root, args, sql } = quota(uid);
  const records = apps.map(a => ({ path: root + "applications/" + a.id + ".json", body: JSON.stringify(a) }));
  if (backend() === "turso") {
    // One SQLite write statement serializes competing requests across instances.
    const [rows] = await turso([{ sql: sql + ` INSERT INTO docs(path,body,updated_at)
      SELECT json_extract(value,'$.path'), json_extract(value,'$.body'), datetime('now')
      FROM balance, json_each(?) WHERE used < cap RETURNING path`,
      args: [...args, arg(JSON.stringify(records))] }]);
    return rows.length === records.length;
  }
  if (backend() !== "fs" || process.env.NODE_ENV === "production") throw new Error("Application billing requires Turso");
  const dirs = ["applications", "spent"].map(p => join(LOCAL_DIR, root, p));
  dirs.forEach(dir => mkdirSync(dir, {recursive:true}));
  if (await trialExhausted(uid)) return false;
  for (const row of records) writeFileSync(join(LOCAL_DIR,row.path), row.body, {flag:"wx"});
  return true;
}

export async function removeChargedApplication(uid:string, id:string) {
  if (!/^[\w-]+$/.test(id)) throw new Error("Invalid application");
  const from = `users/${uid}/applications/${id}.json`;
  const to = `users/${uid}/spent/${id}.json`;
  if (backend() === "turso") {
    await turso([{sql:"UPDATE docs SET path=?, body=json_object('submitted', CASE WHEN coalesce(json_extract(body,'$.source'),'') != 'mcp' AND (json_extract(body,'$.status')='submitted' OR json_extract(body,'$.submittedAt') IS NOT NULL) THEN 1 ELSE 0 END) WHERE path=?", args:[arg(to),arg(from)]}]);
  } else if (backend() === "fs" && existsSync(join(LOCAL_DIR,from))) {
    mkdirSync(dirname(join(LOCAL_DIR,to)),{recursive:true});
    const app = JSON.parse(readFileSync(join(LOCAL_DIR,from),"utf8"));
    renameSync(join(LOCAL_DIR,from),join(LOCAL_DIR,to));
    writeFileSync(join(LOCAL_DIR,to),JSON.stringify({submitted:app.source !== "mcp" && (app.status === "submitted" || !!app.submittedAt)}));
  } else await delDoc(from);
}

// First enabled run sets the permanent cohort boundary. Never backfill existing accounts.
export async function reminderStart(now: number) {
  const path = arg("admin/reminder-start.json");
  const [, rows] = await turso([
    { sql: "INSERT OR IGNORE INTO docs(path,body,updated_at) VALUES(?,?,?)", args:[path,arg(String(now)),arg(new Date(now).toISOString())] },
    { sql: "SELECT body FROM docs WHERE path=?", args:[path] }
  ]);
  const start = Number(text(rows[0][0]));
  if (!Number.isSafeInteger(start) || start <= 0) throw new Error("Invalid reminder start");
  return start;
}

// Reserve before contacting Resend. A competing cron or uncertain delivery must never send twice.
export async function reserveReminder(uid: string, key: string, snapshot: number, now: number) {
  const root = "users/" + uid + "/";
  const prefix = root + "reminders/";
  const [rows] = await turso([{sql: `INSERT OR IGNORE INTO docs(path,body,updated_at)
    SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM docs WHERE path >= ? AND path < ? AND updated_at > ?)
    AND NOT EXISTS (SELECT 1 FROM docs WHERE path = ? AND json_extract(body,'$.disabled') = 1)
    AND NOT EXISTS (SELECT 1 FROM docs WHERE path >= ? AND path < ? AND updated_at >= ?)
    RETURNING path`, args: [arg(prefix + key + ".json"),arg(JSON.stringify({key, status:"reserved"})),arg(new Date(now).toISOString()),
      ...prefixRange(prefix),arg(new Date(now - 86400000).toISOString()),arg(root + "reminder-preferences.json"),
      ...prefixRange(root),arg(new Date(snapshot).toISOString())] }]);
  return rows.length === 1;
}
