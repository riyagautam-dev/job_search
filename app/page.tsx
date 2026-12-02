"use client";

import { useMemo, useState } from "react";
import Progress, { type PageState } from "../components/Progress";
import ResultCard, { daysLeft } from "../components/ResultCard";
import SourcesPanel from "../components/SourcesPanel";
import { CATEGORIES, type Category } from "../config/sources";
import { OPP_TYPES } from "../lib/types";
import type { Opportunity, OppType, RadarEvent, SourceReport, StepId, Understanding } from "../lib/types";

const EXAMPLES = [
  { lookingFor: "Paid AI/ML internship, 3rd year B.Tech", profile: "3rd year B.Tech CSE, Python, machine learning, NLP projects. Interested in remote roles." },
  { lookingFor: "Hackathons for beginners in web dev", profile: "2nd year BCA student, learning React and Node.js, built a couple of small projects." },
  { lookingFor: "Scholarships for engineering students", profile: "1st year B.Tech Mechanical, from a tier-2 city in India, need financial support." },
];

export default function Home() {
  const [lookingFor, setLookingFor] = useState("");
  const [profile, setProfile] = useState("");
  const [cats, setCats] = useState<Category[]>([]); // empty = All
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<StepId | null>(null);
  const [understanding, setUnderstanding] = useState<Understanding | null>(null);
  const [pages, setPages] = useState<PageState[]>([]);
  const [results, setResults] = useState<Opportunity[] | null>(null);
  const [dropped, setDropped] = useState(0);
  const [sources, setSources] = useState<SourceReport[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<OppType | null>(null);
  const [closingSoon, setClosingSoon] = useState(false);
  const [sort, setSort] = useState<"match" | "deadline">("match");

  function toggleCat(c: Category) {
    setCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  function handleEvent(e: RadarEvent) {
    switch (e.type) {
      case "step": setStep(e.step); break;
      case "understood": setUnderstanding(e.understanding); break;
      case "page":
        setPages((prev) => {
          const i = prev.findIndex((p) => p.url === e.url);
          const next: PageState = { url: e.url, label: e.label, status: e.status };
          if (i === -1) return [...prev, next];
          const copy = [...prev];
          copy[i] = next;
          return copy;
        });
        break;
      case "sources": setSources(e.sources); break;
      case "results": setResults(e.results); setDropped(e.droppedExpired); break;
      case "error": setError(e.message); break;
    }
  }

  async function run() {
    if (!lookingFor.trim() || running) return;
    setRunning(true);
    setError(null);
    setResults(null);
    setPages([]);
    setUnderstanding(null);
    setSources([]);
    setStep("understand");
    setTypeFilter(null);
    setClosingSoon(false);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookingFor, profile, categories: cats }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "bad response");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            handleEvent(JSON.parse(line.slice(6)) as RadarEvent);
          } catch {
            /* ignore malformed event */
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error && err.message !== "bad response" && err.message !== "Failed to fetch" ? err.message : "Couldn't reach the server. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  const visible = useMemo(() => {
    if (!results) return [];
    let list = results.filter((o) => !typeFilter || o.type === typeFilter);
    if (closingSoon) list = list.filter((o) => { const d = daysLeft(o.deadline_iso); return d !== null && d <= 14; });
    if (sort === "deadline") {
      list = [...list].sort((a, b) => (a.deadline_iso ?? "9999").localeCompare(b.deadline_iso ?? "9999"));
    }
    return list;
  }, [results, typeFilter, closingSoon, sort]);

  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
      active ? "bg-indigo-600 text-white" : "bg-white text-slate-600 shadow-sm hover:bg-indigo-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;
  const input =
    "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-900";

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:py-16">
      <header className="text-center">
        <h1 className="text-4xl font-extrabold tracking-tight text-indigo-600 sm:text-5xl dark:text-indigo-400">Opportunity Radar</h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">Live opportunities from 20 trusted sources, matched to you</p>
      </header>

      <section className="mt-8 rounded-2xl bg-white p-5 shadow-soft sm:p-7 dark:bg-slate-900">
        <label className="text-sm font-medium">What are you looking for?</label>
        <input className={`${input} mt-1.5`} value={lookingFor} onChange={(e) => setLookingFor(e.target.value)} placeholder="e.g. paid ML internship, remote, or AI hackathons" />

        <label className="mt-4 block text-sm font-medium">About you</label>
        <textarea className={`${input} mt-1.5`} rows={3} value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Course, year, college/city, skills, interests" />

        <div className="mt-4 flex flex-wrap gap-2">
          <button className={chip(cats.length === 0)} onClick={() => setCats([])}>All</button>
          {CATEGORIES.map((c) => (
            <button key={c} className={chip(cats.includes(c))} onClick={() => toggleCat(c)}>{c}</button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Try:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex.lookingFor} className="rounded-lg border border-dashed border-indigo-300 px-3 py-1 text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800" onClick={() => { setLookingFor(ex.lookingFor); setProfile(ex.profile); }}>
              {ex.lookingFor}
            </button>
          ))}
        </div>

        <button
          onClick={run}
          disabled={running || !lookingFor.trim()}
          className="mt-6 w-full rounded-xl bg-indigo-600 py-3.5 text-base font-semibold text-white shadow-soft hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? "Scanning the web…" : "Find opportunities"}
        </button>
      </section>

      {(running || step) && !error && <Progress step={step} understanding={understanding} pages={pages} />}

      {error && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div>
      )}

      {results && (
        <section className="mt-8">
          {results.length === 0 ? (
            <div className="rounded-2xl bg-white p-10 text-center shadow-soft dark:bg-slate-900">
              <p className="text-3xl">📭</p>
              <p className="mt-2 font-semibold">No open opportunities matched right now</p>
              <p className="mt-1 text-sm text-slate-500">
                {dropped > 0 ? `${dropped} expired item(s) were hidden. ` : ""}Try broader wording, other categories, or check back soon - programs open in cycles.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <button className={chip(!typeFilter)} onClick={() => setTypeFilter(null)}>All types</button>
                {OPP_TYPES.filter((t) => results.some((r) => r.type === t)).map((t) => (
                  <button key={t} className={chip(typeFilter === t)} onClick={() => setTypeFilter(typeFilter === t ? null : t)}>{t}</button>
                ))}
                <label className="ml-auto flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={closingSoon} onChange={(e) => setClosingSoon(e.target.checked)} /> Closing soon
                </label>
                <select value={sort} onChange={(e) => setSort(e.target.value as "match" | "deadline")} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900">
                  <option value="match">Best match</option>
                  <option value="deadline">Deadline</option>
                </select>
              </div>
              <p className="mb-3 text-sm text-slate-500">
                {visible.length} opportunit{visible.length === 1 ? "y" : "ies"}
                {dropped > 0 ? ` · ${dropped} expired hidden` : ""}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {visible.map((o, i) => <ResultCard key={`${o.title}-${i}`} o={o} />)}
              </div>
            </>
          )}
        </section>
      )}

      {sources.length > 0 && <SourcesPanel sources={sources} />}
    </main>
  );
}
