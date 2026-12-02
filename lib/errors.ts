export type ErrorKind = "auth" | "rate" | "credits" | "network" | "config" | "other";

export class ApiError extends Error {
  constructor(
    message: string,
    public kind: ErrorKind,
    public service: "TinyFish" | "OpenRouter" | "App",
    public status?: number,
  ) {
    super(message);
  }
}

export function kindFromStatus(status: number): ErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate";
  if (status === 402) return "credits";
  return "other";
}

/** Convert any error into a friendly message. Never leaks raw errors to the UI. */
export function friendlyMessage(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.kind) {
      case "config":
        return err.message;
      case "auth":
        return `Your ${err.service} API key looks wrong. Check .env.local and restart the server.`;
      case "rate":
        return `Too many requests to ${err.service}, wait a minute and try again.`;
      case "credits":
        return `Daily free limit reached for ${err.service}. Try again after it resets or add credit to your account.`;
      case "network":
        return err.service === "TinyFish"
          ? "Couldn't reach TinyFish. Check your internet connection and try again."
          : `Couldn't reach ${err.service}. Check your internet connection and try again.`;
      default:
        if (err.status === 503) return `${err.service} is very busy right now. Please try again in a minute.`;
        return `${err.service} had a problem (${err.status ?? "unknown"}). Please try again in a moment.`;
    }
  }
  return "Something went wrong while building your radar. Please try again.";
}
