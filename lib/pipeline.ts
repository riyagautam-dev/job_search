import {
  CATEGORIES,
  OPEN_WEB_EXCLUDE_DOMAINS,
  SOURCES,
  sourceForUrl,
  sourcesForCategories,
  type Category,
  type Source,
} from "../config/sources";
import { llmJson } from "./llm";
import { tfFetch, tfSearch, type SearchResult } from "./tinyfish";
import { OPP_TYPES } from "./types";
import type { Opportunity, OppType, RadarEvent, RadarInput, SourceReport, SourceStatus, Understanding } from "./types";
import { daysAgoISO, hostOf, isHttpUrl, mapLimit, slugify, todayIST } from "./util";

type Emit = (e: RadarEvent) => void;

const MAX_RESULTS = 30;
const MAX_TRIAGED = 8;
const MAX_PER_DOMAIN = 3;

// ---------------------------------------------------------------- Step 1
async function understand(input: RadarInput, today: string): Promise<Understanding> {
  const prompt = `You help Indian college students find opportunities. Today's date is ${today}.

The student is looking for: "${input.lookingFor}"
About the student: "${input.profile}"
${input.categories.length ? `They restricted the search to these categories: ${input.categories.join(", ")}.` : "They did not restrict categories; decide which fit."}

Return ONLY JSON of this exact shape:
{
  "categories": [subset of ${JSON.stringify(CATEGORIES)}],
  "keywords": [5-8 specific keywords, e.g. "machine learning", "NLP", "Python", "stipend"],
  "skills": [skills of the student],
  "level": "1st year | 2nd year | 3rd year | final year | graduate",
  "location_preference": "remote | <city> | any",
  "search_queries": [exactly 5 short, specific search queries combining keywords with opportunity words like "internship apply", "hackathon registration open", "scholarship 2026-27 last date", "fellowship 2027 apply"]
}`;
  const raw = await llmJson<Partial<Understanding>>("understand", prompt);

  const cats = (Array.isArray(raw.categories) ? raw.categories : []).filter((c): c is Category =>
    (CATEGORIES as string[]).includes(c as string),
  );
  const categories = input.categories.length ? input.categories : cats.length ? cats : [...CATEGORIES];
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : []).map(String).slice(0, 8);
  const search_queries = (Array.isArray(raw.search_queries) ? raw.search_queries : []).map(String).slice(0, 5);
  if (!search_queries.length) search_queries.push(`${input.lookingFor} apply`);

  return {
    categories,
    keywords: keywords.length ? keywords : input.lookingFor.split(/\s+/).slice(0, 5),
    skills: (Array.isArray(raw.skills) ? raw.skills : []).map(String),
    level: String(raw.level ?? "unknown"),
    location_preference: String(raw.location_preference ?? "any"),
    search_queries,
  };
}

// ---------------------------------------------------------------- Step 2A
async function gatherSearch(u: Understanding, sources: Source[], afterDate: string): Promise<SearchResult[]> {
  const domains = Array.from(new Set(sources.map((s) => s.domain)));
  const jobs: { query: string; open: boolean }[] = u.search_queries.map((query) => ({ query, open: false }));
  jobs.push({ query: u.search_queries[0], open: true });
  console.log("[pipeline] search queries:", jobs.map((j) => (j.open ? `[open web] ${j.query}` : j.query)));

  const settled = await mapLimit(jobs, 4, (job) =>
    tfSearch(
      job.open
        ? { query: job.query, excludeDomains: OPEN_WEB_EXCLUDE_DOMAINS, afterDate }
        : { query: job.query, includeDomains: domains, afterDate },
    ),
  );

  // Merge, dedupe by URL, max 3 per domain.
  const seen = new Set<string>();
  const perDomain = new Map<string, number>();
  const merged: SearchResult[] = [];
  for (const list of settled) {
    for (const r of list ?? []) {
      const key = r.url.replace(/#.*$/, "").replace(/\/$/, "");
      if (seen.has(key)) continue;
      const host = hostOf(r.url);
      const n = perDomain.get(host) ?? 0;
      if (n >= MAX_PER_DOMAIN) continue;
      seen.add(key);
      perDomain.set(host, n + 1);
      merged.push(r);
    }
  }
  console.log(`[pipeline] search merged: ${merged.length} unique results`);
  return merged;
}

// ---------------------------------------------------------------- Step 2B
function listingUrls(sources: Source[], u: Understanding): { url: string; source: Source }[] {
  const out: { url: string; source: Source }[] = sources.map((s) => ({ url: s.url, source: s }));
  const internshala = sources.find((s) => s.domain === "internshala.com");
  if (internshala) {
    for (const kw of u.keywords.slice(0, 2)) {
      const slug = slugify(kw);
      if (slug) out.push({ url: `https://internshala.com/internships/${slug}-internship/`, source: internshala });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Step 3
async function triage(results: SearchResult[], u: Understanding, today: string): Promise<string[]> {
  if (!results.length) return [];
  const list = results.slice(0, 60).map((r, i) => ({
    i,
    title: r.title,
    snippet: (r.snippet ?? "").slice(0, 200),
    url: r.url,
    date: r.date ?? null,
  }));
  const prompt = `Today is ${today}. A student wants: ${u.keywords.join(", ")}.
Below are web search results. Pick the ${MAX_TRIAGED} most promising URLs that look like a SPECIFIC opportunity page or a live listing page that is currently open or upcoming.
REJECT: listicles ("top 10", "best", "how to", "tips"), news recaps, winners/results pages, and anything clearly past its date.
Return ONLY JSON: [{"url": "<exact url from the list>", "reason": "<short reason>"}]

RESULTS:
${JSON.stringify(list)}`;
  const raw = await llmJson<{ url: string; reason?: string }[]>("triage", prompt);
  const allowed = new Set(results.map((r) => r.url));
  const picked: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (item && allowed.has(item.url) && !picked.includes(item.url)) {
      picked.push(item.url);
      console.log(`[pipeline] triage KEEP ${item.url} - ${item.reason ?? ""}`);
    }
  }
  return picked.slice(0, MAX_TRIAGED);
}

// ---------------------------------------------------------------- Step 5
async function extractFromPage(
  pageUrl: string,
  text: string,
  sourceName: string,
  u: Understanding,
  input: RadarInput,
  today: string,
): Promise<Opportunity[]> {
  const prompt = `Today's date is ${today}.
Page URL: ${pageUrl}
Source: ${sourceName}
Student keywords: ${u.keywords.join(", ")}
Student profile: ${input.profile}
Student is looking for: ${input.lookingFor}

Extract ONLY real, specific opportunities that are currently open or upcoming as of today. Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array. NEVER invent or guess deadlines. Return a JSON array, max 10 items:
[{ "title", "organization", "type" (one of ${OPP_TYPES.join("|")}), "mode" (Online|In-person|Hybrid|Remote|Unknown), "location", "deadline_text", "deadline_iso" (YYYY-MM-DD or null), "eligibility" (one line), "stipend_or_prize" (or null), "link" (the specific opportunity URL if present in the page, otherwise the page URL), "evidence" (short quote from the page showing the deadline or open status), "keyword_matches" (which student keywords it matches), "fit_score" (1-10, based on keywords, skills, level, location), "why_it_fits" (one sentence written directly to the student) }]

PAGE TEXT:
${text.slice(0, 20000)}`;
  const raw = await llmJson<any[]>(`extract ${pageUrl}`, prompt);
  const arr = Array.isArray(raw) ? raw : [];

  return arr
    .filter((x) => x && typeof x.title === "string" && x.title.trim())
    .slice(0, 10)
    .map((x): Opportunity => {
      const type = OPP_TYPES.includes(x.type) ? (x.type as OppType) : guessType(sourceForUrl(pageUrl)?.category);
      const iso = typeof x.deadline_iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.deadline_iso) && !isNaN(Date.parse(x.deadline_iso)) ? x.deadline_iso : null;
      return {
        title: String(x.title).trim(),
        organization: String(x.organization ?? "").trim(),
        type,
        mode: String(x.mode ?? "Unknown"),
        location: String(x.location ?? ""),
        deadline_text: String(x.deadline_text ?? ""),
        deadline_iso: iso,
        eligibility: String(x.eligibility ?? ""),
        stipend_or_prize: x.stipend_or_prize ? String(x.stipend_or_prize) : null,
        link: isHttpUrl(x.link) ? x.link : pageUrl,
        evidence: String(x.evidence ?? ""),
        keyword_matches: Array.isArray(x.keyword_matches) ? x.keyword_matches.map(String) : [],
        fit_score: Math.max(1, Math.min(10, Math.round(Number(x.fit_score) || 1))),
        why_it_fits: String(x.why_it_fits ?? ""),
        source_name: sourceName,
        page_url: pageUrl,
      };
    });
}

function guessType(cat?: Category): OppType {
  switch (cat) {
    case "Internships": return "Internship";
    case "Hackathons": return "Hackathon";
    case "Scholarships": return "Scholarship";
    case "Fellowships": return "Fellowship";
    case "Open Source": return "Open Source";
    default: return "Competition";
  }
}

// ---------------------------------------------------------------- Step 6
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const infoScore = (o: Opportunity) =>
  [o.deadline_iso, o.stipend_or_prize, o.eligibility, o.evidence, o.organization, o.location].filter(Boolean).length;

export function validateAndRank(items: Opportunity[], today: string): { results: Opportunity[]; dropped: number } {
  let dropped = 0;
  const live = items.filter((o) => {
    if (o.deadline_iso && o.deadline_iso < today) {
      dropped++;
      console.log(`[pipeline] dropped expired: ${o.title} (${o.deadline_iso})`);
      return false;
    }
    return true;
  });

  const byKey = new Map<string, Opportunity>();
  for (const o of live) {
    const key = `${norm(o.title)}|${norm(o.organization)}`;
    const prev = byKey.get(key);
    if (!prev || infoScore(o) > infoScore(prev)) byKey.set(key, o);
  }

  const results = [...byKey.values()]
    .sort((a, b) => {
      if (b.fit_score !== a.fit_score) return b.fit_score - a.fit_score;
      const da = a.deadline_iso ?? "9999-12-31";
      const db = b.deadline_iso ?? "9999-12-31";
      return da < db ? -1 : da > db ? 1 : 0;
    })
    .slice(0, MAX_RESULTS);
  return { results, dropped };
}

// ---------------------------------------------------------------- Orchestrator
export async function runRadar(input: RadarInput, emit: Emit): Promise<void> {
  const today = todayIST();
  console.log(`\n[pipeline] ===== NEW RUN ${today} =====\n[pipeline] input:`, JSON.stringify(input));

  // Step 1
  emit({ type: "step", step: "understand" });
  const u = await understand(input, today);
  console.log("[pipeline] understanding:", JSON.stringify(u));
  emit({ type: "understood", understanding: u });

  const sources = sourcesForCategories(u.categories);

  // Step 2
  emit({ type: "step", step: "search" });
  const afterDate = daysAgoISO(60);
  const listings = listingUrls(sources, u);
  const searchResults = await gatherSearch(u, sources, afterDate).catch((err) => {
    // Search failing shouldn't kill the run if listing pages can still work, except for auth/credit problems.
    if (err?.kind === "auth" || err?.kind === "credits" || err?.kind === "config") throw err;
    console.error("[pipeline] search stage failed:", err?.message ?? err);
    return [] as SearchResult[];
  });

  // Step 3
  const triaged = await triage(searchResults, u, today);
  console.log(`[pipeline] triaged ${triaged.length} URLs`);

  // Step 4
  emit({ type: "step", step: "read" });
  const urlLabel = new Map<string, string>();
  const urlSource = new Map<string, string>(); // url -> source name
  for (const l of listings) {
    urlLabel.set(l.url, l.source.name);
    urlSource.set(l.url, l.source.name);
  }
  for (const url of triaged) {
    if (urlLabel.has(url)) continue;
    const src = sourceForUrl(url);
    urlLabel.set(url, src?.name ?? hostOf(url));
    urlSource.set(url, src?.name ?? hostOf(url));
  }
  const allUrls = [...urlLabel.keys()];
  for (const url of allUrls) emit({ type: "page", url, label: urlLabel.get(url)!, status: "reading" });

  const { pages, failed } = await tfFetch(allUrls);

  const pageStatus = new Map<string, SourceStatus>();
  for (const url of allUrls) {
    const p = pages.get(url);
    const len = p?.text.length ?? 0;
    const status: SourceStatus = !p || failed.has(url) || len === 0 ? "failed" : len >= 500 ? "ok" : "thin";
    pageStatus.set(url, status);
    console.log(`[pipeline] page ${status} (${len} chars): ${url}`);
    emit({ type: "page", url, label: urlLabel.get(url)!, status });
  }

  // Step 5
  emit({ type: "step", step: "match" });
  const readable = allUrls.filter((url) => (pages.get(url)?.text.length ?? 0) >= 150);
  const extracted = await mapLimit(readable, 4, async (url) => {
    const page = pages.get(url)!;
    const items = await extractFromPage(url, page.text, urlSource.get(url)!, u, input, today);
    console.log(`[pipeline] extracted ${items.length} items from ${url}`);
    emit({ type: "page", url, label: urlLabel.get(url)!, status: "done" });
    return items;
  });
  const all = extracted.flat().filter((x): x is Opportunity => !!x);
  console.log(`[pipeline] total extracted: ${all.length}`);

  // Step 6
  const { results, dropped } = validateAndRank(all, today);
  console.log(`[pipeline] final: ${results.length} results, ${dropped} dropped as expired`);

  // Source report
  const usedNames = new Set(sources.map((s) => s.name));
  const reports: SourceReport[] = SOURCES.map((s) => {
    if (!usedNames.has(s.name)) return { name: s.name, domain: s.domain, category: s.category, status: "unused", found: 0 };
    // best status among the source's pages (listing + keyword pages + triaged pages)
    const rank: Record<SourceStatus, number> = { ok: 3, thin: 2, failed: 1, unused: 0 };
    let best: SourceStatus = "failed";
    for (const [url, st] of pageStatus) if (urlSource.get(url) === s.name && rank[st] > rank[best]) best = st;
    return {
      name: s.name,
      domain: s.domain,
      category: s.category,
      status: best,
      found: results.filter((r) => r.source_name === s.name).length,
    };
  });
  emit({ type: "sources", sources: reports });
  emit({ type: "results", results, droppedExpired: dropped });
  emit({ type: "step", step: "done" });
}
