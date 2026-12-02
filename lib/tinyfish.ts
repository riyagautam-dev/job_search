import { ApiError, kindFromStatus } from "./errors";
import { Limiter, sleep } from "./util";

const SEARCH_URL = "https://api.search.tinyfish.ai";
const FETCH_URL = "https://api.fetch.tinyfish.ai";

// TinyFish allows 30 requests/minute per key: keep at most 4 in flight.
const limiter = new Limiter(4);

function apiKey(): string {
  const key = process.env.TINYFISH_API_KEY;
  if (!key || key.startsWith("your_")) {
    throw new ApiError("TINYFISH_API_KEY is missing. Add it to .env.local and restart.", "config", "TinyFish");
  }
  return key;
}

async function request(url: string, init: RequestInit, timeoutMs: number, label: string): Promise<any> {
  const key = apiKey();
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { "X-API-Key": key, ...(init.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      console.error(`[tinyfish] ${label} network error:`, err instanceof Error ? err.message : err);
      throw new ApiError("network", "network", "TinyFish");
    }
    if (res.status === 429 && attempt === 0) {
      console.warn(`[tinyfish] ${label} got 429, retrying in 3s`);
      await sleep(3000);
      continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[tinyfish] ${label} HTTP ${res.status}: ${body.slice(0, 300)}`);
      throw new ApiError(`HTTP ${res.status}`, kindFromStatus(res.status), "TinyFish", res.status);
    }
    return res.json();
  }
  throw new ApiError("HTTP 429", "rate", "TinyFish", 429);
}

export interface SearchResult {
  position?: number;
  title: string;
  snippet: string;
  url: string;
  site_name?: string;
  date?: string;
}

let loggedFirstSearch = false;

export async function tfSearch(opts: {
  query: string;
  includeDomains?: string[];
  excludeDomains?: string[];
  afterDate?: string;
}): Promise<SearchResult[]> {
  const params = new URLSearchParams({ query: opts.query, location: "IN", language: "en" });
  if (opts.afterDate) params.set("after_date", opts.afterDate);
  if (opts.includeDomains?.length) params.set("include_domains", opts.includeDomains.join(","));
  if (opts.excludeDomains?.length) params.set("exclude_domains", opts.excludeDomains.join(","));

  const data = await limiter.run(() =>
    request(`${SEARCH_URL}?${params.toString()}`, { method: "GET" }, 15_000, `search "${opts.query}"`),
  );
  if (!loggedFirstSearch) {
    loggedFirstSearch = true;
    console.log("[tinyfish] RAW first search response:", JSON.stringify(data).slice(0, 2000));
  }
  const results: SearchResult[] = Array.isArray(data?.results) ? data.results : [];
  console.log(`[tinyfish] search "${opts.query}" -> ${results.length} results`);
  return results.filter((r) => r && typeof r.url === "string");
}

export interface FetchedPage {
  url: string;
  title: string;
  text: string;
}

// In-memory page cache (30 minutes) to save API calls.
const CACHE_TTL_MS = 30 * 60 * 1000;
const pageCache = new Map<string, { at: number; page: FetchedPage }>();

export interface FetchOutcome {
  pages: Map<string, FetchedPage>; // keyed by requested URL
  failed: Set<string>;
}

export async function tfFetch(urls: string[]): Promise<FetchOutcome> {
  const pages = new Map<string, FetchedPage>();
  const failed = new Set<string>();
  const toFetch: string[] = [];

  for (const url of Array.from(new Set(urls))) {
    const cached = pageCache.get(url);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      pages.set(url, cached.page);
    } else {
      toFetch.push(url);
    }
  }
  if (pages.size) console.log(`[tinyfish] ${pages.size} page(s) served from cache`);

  const batches: string[][] = [];
  for (let i = 0; i < toFetch.length; i += 10) batches.push(toFetch.slice(i, i + 10));

  await Promise.all(
    batches.map(async (batch) => {
      try {
        const data = await limiter.run(() =>
          request(
            FETCH_URL,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ urls: batch }),
            },
            150_000,
            `fetch batch of ${batch.length}`,
          ),
        );
        const results: any[] = Array.isArray(data?.results) ? data.results : [];
        for (const r of results) {
          const text = typeof r?.text === "string" ? r.text : "";
          const page: FetchedPage = { url: r.url, title: r.title ?? "", text };
          const requested = batch.find((u) => u === r.url || u === r.final_url) ?? r.url;
          pages.set(requested, page);
          if (text.length > 0) pageCache.set(requested, { at: Date.now(), page });
        }
        for (const u of batch) if (!pages.has(u)) failed.add(u);
        const errs: any[] = Array.isArray(data?.errors) ? data.errors : [];
        for (const e of errs) console.warn(`[tinyfish] fetch error for ${e?.url}: ${e?.error ?? e?.message ?? "unknown"}`);
      } catch (err) {
        // Auth/credit problems should stop the whole run; other failures just mark the batch failed.
        if (err instanceof ApiError && (err.kind === "auth" || err.kind === "credits" || err.kind === "config")) throw err;
        console.error("[tinyfish] fetch batch failed:", err instanceof Error ? err.message : err);
        for (const u of batch) failed.add(u);
      }
    }),
  );

  for (const [url, p] of pages) console.log(`[tinyfish] fetched ${p.text.length} chars <- ${url}`);
  return { pages, failed };
}
