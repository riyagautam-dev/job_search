import { CATEGORIES, type Category } from "../../../config/sources";
import { ApiError, friendlyMessage } from "../../../lib/errors";
import { runRadar } from "../../../lib/pipeline";
import type { RadarEvent, RadarInput } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const lookingFor = String(body?.lookingFor ?? "").trim().slice(0, 500);
  const profile = String(body?.profile ?? "").trim().slice(0, 1000);
  const categories = (Array.isArray(body?.categories) ? body.categories : []).filter((c: string): c is Category =>
    (CATEGORIES as string[]).includes(c),
  );
  if (!lookingFor) {
    return Response.json({ error: "Tell us what you're looking for." }, { status: 400 });
  }
  const input: RadarInput = { lookingFor, profile, categories };

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: RadarEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* client disconnected */
        }
      };
      try {
        await runRadar(input, emit);
      } catch (err) {
        console.error("[radar] run failed:", err instanceof Error ? err.stack ?? err.message : err);
        const message = err instanceof ApiError || err instanceof Error ? friendlyMessage(err) : friendlyMessage(null);
        emit({ type: "error", message });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
