"use client";

import type { StepId, Understanding } from "../lib/types";

const STEPS: { id: StepId; label: string }[] = [
  { id: "understand", label: "Understanding you" },
  { id: "search", label: "Searching trusted sites" },
  { id: "read", label: "Reading pages" },
  { id: "match", label: "Matching" },
  { id: "done", label: "Done" },
];

export interface PageState {
  url: string;
  label: string;
  status: "reading" | "ok" | "thin" | "failed" | "done";
}

const pill: Record<PageState["status"], string> = {
  reading: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 animate-pulse",
  ok: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  thin: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  failed: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
  done: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export default function Progress({
  step,
  understanding,
  pages,
}: {
  step: StepId | null;
  understanding: Understanding | null;
  pages: PageState[];
}) {
  const current = STEPS.findIndex((s) => s.id === step);
  return (
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-soft dark:bg-slate-900">
      <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {STEPS.map((s, i) => {
          const done = i < current || step === "done";
          const active = i === current && step !== "done";
          return (
            <li key={s.id} className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${
                  done ? "bg-emerald-500 text-white" : active ? "animate-pulse bg-indigo-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span className={active ? "font-semibold text-indigo-600 dark:text-indigo-400" : done ? "" : "text-slate-400"}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      {understanding && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">What I understood</p>
          <div className="flex flex-wrap gap-2">
            {understanding.keywords.map((k) => (
              <span key={k} className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {k}
              </span>
            ))}
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {understanding.level} · {understanding.location_preference}
            </span>
          </div>
        </div>
      )}

      {pages.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {pages.map((p) => (
            <span key={p.url} title={p.url} className={`rounded-full px-2.5 py-1 text-xs ${pill[p.status]}`}>
              {p.label}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
