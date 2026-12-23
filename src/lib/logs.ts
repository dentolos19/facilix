export interface Logger {
  debug(event: string, data?: Record<string, unknown>): void;
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

/**
 * Describes a failure for the logs. Drizzle's own message is `Failed query: …` and holds the statement's values, so
 * the driver's message, which it keeps in `cause`, replaces it.
 */
export function describeError(error: unknown): string {
  const source = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  if (!(source instanceof Error)) return String(source);
  if (source.message.startsWith("Failed query")) return "A database query failed.";
  return source.name === "Error" ? source.message : `${source.name}: ${source.message}`;
}

/**
 * Creates a logger that writes one JSON object per line, which Workers Logs indexes by field. Name events in
 * snake_case and log IDs, never tokens, emails, prompts, or message content.
 */
export function createLogger(source: string): Logger {
  const emit = (level: keyof Logger, event: string, data: Record<string, unknown> = {}) => {
    const { error, ...context } = data;
    console[level](
      JSON.stringify({
        event,
        level,
        source,
        ...context,
        ...(error === undefined ? {} : { error: describeError(error) }),
      }),
    );
  };

  return {
    debug: (event, data) => emit("debug", event, data),
    info: (event, data) => emit("info", event, data),
    warn: (event, data) => emit("warn", event, data),
    error: (event, data) => emit("error", event, data),
  };
}
