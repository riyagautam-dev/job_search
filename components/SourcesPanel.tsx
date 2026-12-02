"use client";

import { useState } from "react";
import type { SourceReport, SourceStatus } from "../lib/types";

const dot: Record<SourceStatus, string> = {
  ok: "bg-emerald-500",
  thin: "bg-amber-400",
  failed: "bg-red-500",
  unused: "bg-slate-300 dark:bg-slate-600",
};

export default function SourcesPanel({ sources }: { sources: SourceReport[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-soft dark:bg-slate-900">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left font-semibold">
        <span>Sources ({sources.length})</span>
        <span className="text-slate-400">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {sources.map((s) => (
            <li key={s.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
              <span className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${dot[s.status]}`} />
                {s.name}
              </span>
              <span className="text-xs text-slate-500">{s.status === "unused" ? "not used" : `${s.found} found`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
