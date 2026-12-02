# Opportunity Radar

Helps Indian college students find **currently open** internships, hackathons, competitions, scholarships, fellowships and open-source programs that match their profile, using live web data.

**How it works:** the AI model understands your goal and profile → TinyFish Search finds pages on 20 trusted sources (plus one open-web search) → the AI model triages the results → TinyFish Fetch reads the pages → the AI model extracts opportunities and scores fit → code drops expired items, dedupes and ranks. Progress streams to the UI over Server-Sent Events. All API calls run server-side; keys never reach the browser.

## Setup

1. **Install:** `npm install`
2. **Add keys:** copy `.env.example` to `.env.local` and set `TINYFISH_API_KEY` and `OPENROUTER_API_KEY` (optionally `OPENROUTER_MODEL` and `OPENROUTER_FALLBACK_MODELS`; the default is a free model with free fallbacks).
3. **Check sources:** `npm run test:sources` fetches all 20 source URLs and prints status, characters returned and a text preview.
4. **Run:** `npm run dev` and open http://localhost:3000

## Adding or removing sources

Edit [config/sources.ts](config/sources.ts). Each entry is `{ name, url, domain, category, jsHeavy }`. Add a line to add a source, delete one to remove it. The UI sources panel and the search domain filters update automatically.

## Notes

- Items with no listed deadline are kept and labelled "Deadline not listed - check link". Items with a past deadline are never shown.
- `jsHeavy` sources (Hack2skill, DoraHacks, Unstop, Kaggle, Buddy4Study) may return thin text with Fetch. They are candidates for the TinyFish Agent API in a future version.
- TinyFish limit is 30 requests/minute; the app caps concurrency at 4 and retries once on 429. Fetched pages are cached in memory for 30 minutes.
- Every pipeline step logs to the server console (queries, results, triage reasons, characters per page, items extracted, items dropped as expired).
