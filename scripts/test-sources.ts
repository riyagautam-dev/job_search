import { config } from "dotenv";
import { SOURCES } from "../config/sources";
import { tfFetch } from "../lib/tinyfish";

config({ path: ".env.local" });

async function main() {
  if (!process.env.TINYFISH_API_KEY) {
    console.error("TINYFISH_API_KEY missing. Copy .env.example to .env.local and add your key.");
    process.exit(1);
  }
  console.log(`Fetching ${SOURCES.length} sources...\n`);
  const { pages, failed } = await tfFetch(SOURCES.map((s) => s.url));

  const rows = SOURCES.map((s) => {
    const p = pages.get(s.url);
    const len = p?.text.length ?? 0;
    const status = !p || failed.has(s.url) || len === 0 ? "failed" : len >= 500 ? "ok" : "thin";
    return {
      name: s.name,
      status,
      chars: len,
      preview: (p?.text ?? "").replace(/\s+/g, " ").slice(0, 120),
    };
  });
  console.table(rows);
  const ok = rows.filter((r) => r.status === "ok").length;
  console.log(`\n${ok}/${rows.length} sources OK, ${rows.filter((r) => r.status === "thin").length} thin, ${rows.filter((r) => r.status === "failed").length} failed.`);
}

main().catch((e) => {
  console.error("Test failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
