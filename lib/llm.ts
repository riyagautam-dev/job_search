import { ApiError, kindFromStatus } from "./errors";
import { Limiter, sleep } from "./util";

// LLM calls go through OpenRouter (OpenAI-compatible API) so many models can back each other up.
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const limiter = new Limiter(4);

const DEFAULT_MODEL = "google/gemma-4-31b-it:free";
const DEFAULT_FALLBACKS = [
  "google/gemma-4-26b-a4b-it:free",
  "baidu/ernie-5.5-flash-preview:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "deepseek/deepseek-v4.1-flash", // cheap paid last resort (needs a little credit; skipped if unavailable)
];

export const llmModel = () => process.env.OPENROUTER_MODEL || DEFAULT_MODEL;

function apiKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || key.startsWith("your_")) {
    throw new ApiError("OPENROUTER_API_KEY is missing. Add it to .env.local and restart.", "config", "OpenRouter");
  }
  return key;
}

/** Pull JSON out of a model reply, tolerating code fences and surrounding prose. */
function parseJson(text: string): any {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[\[{]/);
    const end = Math.max(cleaned.lastIndexOf("]"), cleaned.lastIndexOf("}"));
    if (start === -1 || end <= start) throw new SyntaxError("no JSON found in model reply");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

async function callModel(model: string, prompt: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
        "X-Title": "Opportunity Radar",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: "You are a precise assistant. Reply with valid JSON only: no prose, no markdown fences." },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError("network", "network", "OpenRouter");
  }
  const body: any = await res.json().catch(() => null);
  if (!res.ok || body?.error) {
    const status = res.ok ? Number(body?.error?.code) || 500 : res.status;
    const msg = String(body?.error?.message ?? `HTTP ${status}`);
    const err = new ApiError(msg, kindFromStatus(status), "OpenRouter", status);
    throw err;
  }
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new SyntaxError("empty model reply");
  return content;
}

/** Call an LLM and return parsed JSON. Falls back through other models when one is busy, limited or unavailable. */
export async function llmJson<T>(label: string, prompt: string): Promise<T> {
  apiKey(); // fail fast if missing
  const fallbacks = process.env.OPENROUTER_FALLBACK_MODELS
    ? process.env.OPENROUTER_FALLBACK_MODELS.split(",").map((m) => m.trim()).filter(Boolean)
    : DEFAULT_FALLBACKS;
  const models = [llmModel(), ...fallbacks.filter((m) => m !== llmModel())];

  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const text = await limiter.run(() => callModel(model, prompt));
      const parsed = parseJson(text);
      console.log(`[llm] ${label} ok via ${model}`);
      return parsed as T;
    } catch (err: any) {
      lastErr = err;
      console.error(`[llm] ${label} (${model}) failed:`, String(err?.message ?? err).slice(0, 200));
      // A bad key will fail on every model: stop immediately.
      if (err instanceof ApiError && (err.kind === "auth" || err.kind === "config")) throw err;
      if (err instanceof ApiError && err.kind === "network" && i === 0) await sleep(1500);
      if (err instanceof ApiError && err.kind === "rate") await sleep(1500);
    }
  }

  if (lastErr instanceof ApiError) throw lastErr;
  if (lastErr instanceof SyntaxError) throw new ApiError("The AI returned an unreadable answer", "other", "OpenRouter");
  throw new ApiError("network", "network", "OpenRouter");
}
