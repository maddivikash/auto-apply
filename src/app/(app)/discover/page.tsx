import { runnerOnline } from "@/lib/runner-link";
import { SubmissionSwitch } from "@/components/submission-mode";
import { ApplicationForm } from "@/components/application-form";
import { TopMatches } from "@/components/top-matches";
import { listApplications, queueApplications } from "@/lib/store";
import { scheduleProcessing } from "@/lib/apply/schedule";
import { nanoid } from "nanoid";
import Link from "next/link";
import { ExternalLink, SearchX } from "lucide-react";
import { requireUserId } from "@/lib/auth";
import { getProfile, getSettings, saveSettings } from "@/lib/store";
import { Settings } from "@/lib/profile/types";
import { withProfileFallback } from "@/lib/apply/answers";
import { allCompanies, allListings, recentListings, rankListings, fieldsOf, JOB_FIELDS, type JobField } from "@/lib/jobs/boards";
import { searchCountryForLocation } from "@/lib/jobs/countries";
import type { Board } from "@/lib/jobs/fetch";
import { addCompanyAction, setSearchCountryAction } from "../../actions";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { AutoSubmitForm, FilterLink, FilterProvider, PendingRegion } from "@/components/auto-submit-form";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BOARDS: Board[] = ["greenhouse", "ashby", "lever"];
const PAGE_SIZE = 20;
const BOARD_NAME: Record<Board, string> = { greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever" };

export default async function Discover({ searchParams }: { searchParams: Promise<{ q?: string; location?: string; board?: string; added?: string; error?: string; page?: string; field?: string; from?: string; sort?: string; posted?: string }> }) {
  const uid = await requireUserId();
  const sp = await searchParams;
  const [profile, settings, companies] = await Promise.all([getProfile(uid), getSettings(uid), allCompanies(uid)]);
  const known = withProfileFallback(Settings.parse(settings ?? {}), profile);
  // The field comes from the URL when picked, otherwise from the last pick; a new pick is remembered.
  const isField = (f: string): f is JobField => JOB_FIELDS.some((x) => x.id === f);
  const picked = sp.field ?? known.jobField;
  const field: JobField | undefined = picked && isField(picked) ? picked : undefined;
  if (sp.field !== undefined && sp.field !== (settings?.jobField ?? "")) await saveSettings(uid, { ...Settings.parse(settings ?? {}), jobField: field ?? "" });
  // Title words start empty: the person types what they want. The field and location already narrow the list.
  const q = sp.q ?? "";
  const rawCountry = known.searchCountry || known.workAuthorizedCountries.split(",")[0].trim();
  const country = rawCountry ? rawCountry.charAt(0).toUpperCase() + rawCountry.slice(1) : "";
  const needsCountry = !country && !sp.location;
  const defaultLocation = country;
  const location = sp.location ?? defaultLocation;
  // By default show all currently open jobs, including those without a posting date.
  const defaultQ = "";
  const filtered = !!field || q !== defaultQ || location !== defaultLocation || (sp.posted ?? "all") !== "all" || sp.sort === "newest" || !!sp.board;
  const boards = (sp.board || "").split(",").filter((b): b is Board => BOARDS.includes(b as Board));
  const listings = await allListings(companies);
  // Date filtering is opt-in, since a board can have open jobs with older or missing dates.
  const posted = (["7", "30", "90", "all"] as const).find((x) => x === sp.posted) ?? "all";
  const sort = sp.sort === "newest" ? "newest" : "match";
  const recent = recentListings(listings, posted);
  const countryFilter = location.replace(/,\s*remote$/i, "").trim();
  const selected = searchCountryForLocation(countryFilter) || (country && countryFilter.toLowerCase() === country.toLowerCase() ? country : undefined);
  let ranked = rankListings(recent, { profile, searchCountry: selected, strictCountry: true, query: q, location, limit: recent.length, boards: boards.length ? boards : undefined, field });
  // By time, not by text: boards write dates with different time-zone offsets.
  if (sort === "newest") ranked = [...ranked].sort((a, b) => (Date.parse(b.postedAt || "") || 0) - (Date.parse(a.postedAt || "") || 0));
  const welcome = !!profile && sp.from === "resume";
  const seen = new Set(welcome ? (await listApplications(uid)).map(a => a.url) : []);
  const top = [];
  if (welcome) for (const job of ranked) {
    if (!job.fit?.recommend || job.fit.percent === null || seen.has(job.url)) continue;
    seen.add(job.url);
    top.push({ title: job.title, company: job.company, location: job.location, url: job.url, percent: job.fit.percent, hits: job.fit.hits.slice(0,3) });
    if (top.length === 3) break;
  }
  // The server action captures the exact offers shown, never an arbitrary posting from the client.
  const offered = top.map(job => job.url);
  async function enqueue(urls: string[], auto: boolean) {
    "use server";
    const userId = await requireUserId();
    if (userId !== uid || !Array.isArray(urls) || !urls.length || urls.length > 3 ||
        !urls.every(url => offered.includes(url)) || !(await getProfile(userId))) throw new Error("Invalid selection");
    const existing = new Set((await listApplications(userId)).map(a => a.url));
    const selected = [...new Set(urls)];
    const apps = selected.filter(url => !existing.has(url)).map(url => {
      const id = nanoid(10);
      const now = new Date().toISOString();
      return { id, userId, url, createdAt: now, updatedAt: now, status: "queued" as const, questions: [], autoAfterPrep: auto === true };
    });
    if (!(await queueApplications(userId, apps))) return null;
    for (const app of apps) scheduleProcessing(userId, app.id);
    return { selected, setup: auto === true && apps.length > 0 && !(await runnerOnline(userId)), count: apps.length };
  }
  const pages = Math.max(1, Math.ceil(ranked.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const results = ranked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => { const p = new URLSearchParams({ q, location, field: field ?? "", posted, sort }); if (boards.length) p.set("board", boards.join(",")); if (n > 1) p.set("page", String(n)); return `/discover?${p}`; };
  const openByToken = new Map<string, number>();
  for (const l of listings) openByToken.set(`${l.board}/${l.token.toLowerCase()}`, (openByToken.get(`${l.board}/${l.token.toLowerCase()}`) || 0) + 1);
  const toggleBoard = (b: Board) => { const set = new Set(boards); if (set.has(b)) set.delete(b); else set.add(b); const p = new URLSearchParams({ q, location, field: field ?? "", posted, sort }); if (set.size) p.set("board", [...set].join(",")); return `/discover?${p}`; };
  return (
    <FilterProvider>
    {top.length > 0 && <TopMatches jobs={top} enqueue={enqueue} />}
    <div className="space-y-8">
      <PageHeader title={sp.from === "resume" ? "Your top job matches" : "Browse jobs"} description={`${ranked.length.toLocaleString()} open roles${selected ? " in " + selected : ""} across ${new Set(ranked.map(l => l.company)).size} companies. Updated every six hours. Browse and apply manually for free.`} />

      {profile && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-go-soft px-5 py-4">
        <div><h2 className="font-semibold">{sp.from === "resume" ? "Profile saved. Here are your matches." : "Your resume matches"}</h2>
        <p className="mt-1 text-sm text-muted">Scores compare your closest past role, seniority and skills with the posting. Title only means there isn’t enough detail to score.</p></div>
        <Link className="btn-ghost h-9" href="/profile">Review profile</Link>
      </div>}
      {sp.from === "answers" && <p className="rounded-[var(--radius-ctl)] bg-go-soft px-4 py-3 text-[13.5px]"><span className="font-medium text-go">You are set up.</span> Pick a role below and press Auto apply, or paste any Greenhouse, Lever or Ashby link on Applications.</p>}
      {needsCountry && (
        <form action={setSearchCountryAction} className="flex flex-col gap-3 border border-line-strong bg-surface p-4 md:flex-row md:items-center md:px-5">
          <div className="flex items-start gap-3 md:flex-1">
            <span className="mt-[3px] h-2 w-2 shrink-0 bg-accent" aria-hidden />
            <div><div className="text-[14px] font-medium">Which country do you want to work in?</div><p className="mt-0.5 text-[13px] text-muted">Choose a country for job recommendations. This won’t change your work authorization answers.</p></div>
          </div>
          <input name="country" placeholder="Country" className="field mono h-9 md:w-48" aria-label="Country" required />
          <SubmitButton pending="Saving" className="btn-primary h-9">Show roles</SubmitButton>
        </form>
      )}
      {/* Keyed by the active filters, so the boxes show them after Reset or Back instead of what was last typed. */}
      <AutoSubmitForm key={[field, q, location, posted, sort].join("|")} className="space-y-3">
        <div className="panel flex flex-col gap-2 p-2 md:flex-row">
        <select name="field" defaultValue={field ?? ""} className="field h-11 text-[13.5px] md:w-52" aria-label="Job field">
          <option value="">All job fields</option>
          {JOB_FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <input name="q" defaultValue={q} placeholder="Title words: AI agents, platform, growth" className="field mono h-11 flex-1 text-[13.5px]" aria-label="Title words" />
        <input name="location" defaultValue={location} placeholder="Country or city" className="field mono h-11 md:w-64 text-[13.5px]" aria-label="Country or city" />
        {boards.length > 0 && <input type="hidden" name="board" value={boards.join(",")} />}
        <button className="btn-primary h-11 px-5">Search</button>
        </div>
        {/* Applied the moment they change; the search words above need Enter or Search. */}
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="text-muted">Posted</span>
        <select name="posted" defaultValue={posted} className="field h-8 w-auto py-0 pl-2.5 text-[12.5px]" aria-label="Posted">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 3 months</option>
          <option value="all">Any time</option>
        </select>
          <span className="ml-2 text-muted">Sort by</span>
        <select name="sort" defaultValue={sort} className="field h-8 w-auto py-0 pl-2.5 text-[12.5px]" aria-label="Sort by">
          <option value="match">Best match</option>
          <option value="newest">Newest first</option>
        </select>
        {filtered && <FilterLink href="/discover?field=" className="ml-2 inline-flex h-8 items-center gap-1 rounded-[var(--radius-ctl)] px-2.5 text-accent hover:bg-accent-soft">↺ Reset filters</FilterLink>}
        </div>
      </AutoSubmitForm>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        <span className="text-muted">Boards:</span>
        {BOARDS.map((b) => <FilterLink key={b} href={toggleBoard(b)} className={`pill border ${boards.includes(b) || !boards.length ? "border-line-strong text-fg" : "border-line text-faint"}`}>{BOARD_NAME[b]}</FilterLink>)}
        <span className="ml-auto text-faint">Listings refresh every six hours.</span>
      </div>

      <PendingRegion>
      <section className="panel overflow-hidden">
        <div className="panel-head"><h2 className="text-[15px] font-semibold">{sort === "newest" ? "Newest first" : needsCountry ? "Matches everywhere" : "Best matches"}{posted !== "all" ? <span className="ml-2 text-[12.5px] font-normal text-muted">posted in the last {posted === "7" ? "7 days" : posted === "30" ? "30 days" : "3 months"}</span> : null}</h2><div className="flex flex-wrap items-center gap-4"><span className="meta">{ranked.length ? `${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + results.length} of ${ranked.length}` : "0"}{needsCountry ? ", set a country above to rank by place" : ""}</span>{profile && results.length > 0 && <SubmissionSwitch />}</div></div>
        {results.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-surface-2 text-accent"><SearchX size={22} /></span>
            <h3 className="mt-4 text-[16px] font-medium">No roles matched</h3>
            <p className="mx-auto mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted">Try fewer words, widen the location to a country or Remote, or pick a different field.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2"><Link href={`/discover?${new URLSearchParams({ q: "", location, field: field ?? "", posted, sort })}`} className="btn-ghost h-9">Clear the search words</Link><Link href={`/discover?${new URLSearchParams({ q, location: "Remote", field: field ?? "", posted, sort })}`} className="btn-ghost h-9">Show remote roles</Link>{posted !== "all" && <Link href={`/discover?${new URLSearchParams({ q, location, field: field ?? "", posted: "all", sort })}`} className="btn-ghost h-9">Show older roles</Link>}</div>
          </div>
        ) : (
          <ul className="divide-rows">
            {results.map((l) => (
              <li key={`${l.board}/${l.token}/${l.id}`} className="grid gap-3 px-5 py-3.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                    {l.fit && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${(l.fit.percent ?? 0) >= 70 ? "bg-go-soft text-go" : "bg-surface-2 text-muted"}`}>{l.fit.percent === null ? "Title only" : `${l.fit.percent}% match`}</span>}
                    {l.company}, {l.title}
                  </div>
                  {l.fit && <p className="mt-1 text-xs text-muted">{[
                    l.fit.closest && "Closest role: " + l.fit.closest,
                    l.fit.hits.length ? "Matched: " + l.fit.hits.slice(0, 4).join(", ") : "",
                    l.fit.missing.length ? "Not found on resume: " + l.fit.missing.slice(0, 3).join(", ") : ""
                  ].filter(Boolean).join(" · ")}</p>}
                  <div className="meta mt-1 flex flex-wrap items-center gap-x-3"><span className="truncate">{l.location || (l.remote ? "Remote" : "Location not listed")}</span><span>{BOARD_NAME[l.board]}</span>{fieldsOf(l.title).map((f) => <span key={f} className={f === field ? "text-accent" : ""}>{JOB_FIELDS.find((x) => x.id === f)!.label}</span>)}{l.postedAt && <span>{new Date(l.postedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>}</div>
                </div>
                <a href={l.url} target="_blank" rel="noreferrer" className="btn-quiet h-8 text-[12.5px]"><ExternalLink size={13} /> Apply manually</a>
                {profile
                  ? <ApplicationForm url={l.url} />
                  : <button type="button" disabled title="Upload your resume first: every application is written from it" className="btn-ghost h-8 cursor-not-allowed text-[12.5px] opacity-40">Prepare</button>}
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <nav className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px]" aria-label="Pages">
            {page > 1 ? <FilterLink href={pageHref(page - 1)} className="btn-ghost h-8">Previous</FilterLink> : <span />}
            <span className="meta">Page {page} of {pages}</span>
            {page < pages ? <FilterLink href={pageHref(page + 1)} className="btn-ghost h-8">Next</FilterLink> : <span />}
          </nav>
        )}
      </section>
      </PendingRegion>

      <section className="panel">
        <div className="panel-head"><h2 className="text-[15px] font-semibold">Companies you can apply to</h2><span className="meta">{companies.length} companies</span></div>
        <div className="grid gap-6 p-5 md:grid-cols-3">
          {BOARDS.map((b) => (
            <div key={b}>
              <div className="mb-2 flex items-baseline justify-between"><h3 className="text-[13.5px] font-medium">{BOARD_NAME[b]}</h3><span className="meta">{companies.filter((c) => c.board === b).length}</span></div>
              <ul className="flex flex-wrap gap-1.5">
                {companies.filter((c) => c.board === b).sort((x, y) => x.name.localeCompare(y.name)).map((c) => {
                  const n = openByToken.get(`${c.board}/${c.token.toLowerCase()}`) || 0;
                  const href = c.board === "greenhouse" ? `https://job-boards.greenhouse.io/${c.token}` : c.board === "ashby" ? `https://jobs.ashbyhq.com/${c.token}` : `https://jobs.lever.co/${c.token}`;
                  return <a key={c.token} href={href} target="_blank" rel="noreferrer" className="pill border border-line text-fg hover:border-line-strong" title={`${n} open roles`}>{c.name}<span className="text-faint">{n}</span></a>;
                })}
              </ul>
            </div>
          ))}
        </div>
        <form action={addCompanyAction} className="flex flex-col gap-2 border-t border-line p-5 md:flex-row md:items-center">
          <label className="text-[13px] text-muted md:w-64">Add a company by its careers URL</label>
          <input name="careersUrl" placeholder="https://jobs.ashbyhq.com/acme" className="field mono flex-1 text-[13px]" aria-label="Careers URL" />
          <SubmitButton pending="Adding" className="btn-ghost">Add company</SubmitButton>
          {sp.added && <span className="text-[13px] text-go">Added {sp.added}.</span>}
          {sp.error && <span className="text-[13px] text-danger">{sp.error}</span>}
        </form>
      </section>
    </div>
    </FilterProvider>
  );
}
