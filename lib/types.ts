import type { Category } from "@/config/sources";

export type OppType =
  | "Internship"
  | "Hackathon"
  | "Competition"
  | "Scholarship"
  | "Fellowship"
  | "Open Source";

export const OPP_TYPES: OppType[] = [
  "Internship",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Fellowship",
  "Open Source",
];

export interface RadarInput {
  lookingFor: string;
  profile: string;
  categories: Category[]; // empty = "All" (let the AI decide)
}

export interface Understanding {
  categories: Category[];
  keywords: string[];
  skills: string[];
  level: string;
  location_preference: string;
  search_queries: string[];
}

export interface Opportunity {
  title: string;
  organization: string;
  type: OppType;
  mode: string;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  source_name: string; // added in code: "via <source>"
  page_url: string;
}

export type StepId = "understand" | "search" | "read" | "match" | "done";
export type SourceStatus = "ok" | "thin" | "failed" | "unused";

export interface SourceReport {
  name: string;
  domain: string;
  category: string;
  status: SourceStatus;
  found: number;
}

export type RadarEvent =
  | { type: "step"; step: StepId; message?: string }
  | { type: "understood"; understanding: Understanding }
  | { type: "page"; url: string; label: string; status: "reading" | "ok" | "thin" | "failed" | "done" }
  | { type: "sources"; sources: SourceReport[] }
  | { type: "results"; results: Opportunity[]; droppedExpired: number }
  | { type: "error"; message: string };
