export function clerkErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object") {
    return error instanceof Error && error.message ? error.message : fallback;
  }
  const record = error as { longMessage?: unknown; message?: unknown; errors?: { longMessage?: unknown; message?: unknown }[] };
  if (typeof record.longMessage === "string" && record.longMessage.trim()) return record.longMessage;
  const nested = record.errors?.[0];
  if (nested && typeof nested.longMessage === "string" && nested.longMessage.trim()) return nested.longMessage;
  if (nested && typeof nested.message === "string" && nested.message.trim()) return nested.message;
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  return fallback;
}
