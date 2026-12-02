"use client";

import type { Opportunity, OppType } from "../lib/types";

const typeColor: Record<OppType, string> = {
  Internship: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  Hackathon: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
  Competition: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300",
  Scholarship: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  Fellowship: "bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300",
  "Open Source": "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

export function daysLeft(iso: string | null): number | null {
  if (!iso) return null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);
}

function scoreColor(n: number) {
  if (n >= 8) return "border-emerald-500 text-emerald-600";
  if (n >= 5) return "border-amber-500 text-amber-600";
  return "border-slate-400 text-slate-500";
}

export default function ResultCard({ o }: { o: Opportunity }) {
  const left = daysLeft(o.deadline_iso);
  const urgent = left !== null && left <= 7;

  return (
    <article className="flex flex-col rounded-2xl bg-white p-5 shadow-soft transition hover:-translate-y-0.5 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeColor[o.type]}`}>{o.type}</span>
          <h3 className="mt-2 text-base font-semibold leading-snug">{o.title}</h3>
          <p className="text-sm text-slate-500">{o.organization}</p>
        </div>
        <div
          title="Fit score"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${scoreColor(o.fit_score)}`}
        >
          {o.fit_score}
        </div>
      </div>

      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
        {o.mode}
        {o.location && o.location !== "Unknown" ? ` · ${o.location}` : ""}
      </p>

      <p className={`mt-1 text-sm font-medium ${o.deadline_iso ? (urgent ? "text-red-600" : "") : "text-slate-400"}`}>
        {o.deadline_iso
          ? `Deadline: ${o.deadline_text || o.deadline_iso}${left !== null ? ` (${left === 0 ? "today" : `${left}d left`})` : ""}`
          : "Deadline not listed - check link"}
      </p>

      {o.stipend_or_prize && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">💰 {o.stipend_or_prize}</p>}
      {o.eligibility && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">🎓 {o.eligibility}</p>}
      {o.why_it_fits && <p className="mt-3 text-sm italic text-slate-700 dark:text-slate-300">{o.why_it_fits}</p>}

      {o.keyword_matches.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {o.keyword_matches.slice(0, 6).map((k) => (
            <span key={k} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {k}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between pt-4">
        <span className="text-xs text-slate-400">via {o.source_name}</span>
        <a
          href={o.link}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Apply / View
        </a>
      </div>
    </article>
  );
}
