/** The server refused a chat request and said why in words people can act on. */
export class ChatRefusedError extends Error {}

const DEFAULT_ERROR = "The answer did not arrive. Check your connection and ask again.";

function findChatRefusal(error: Error): ChatRefusedError | undefined {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    if (cause instanceof ChatRefusedError) return cause;
  }
  return undefined;
}

/**
 * Keeps a refusal from being lost when `@tanstack/ai-client` turns a rejected stream into a `RUN_ERROR` chunk whose
 * message is only a string (dropping `error.cause`).
 */
export function resolveChatError(error: Error | undefined, refusedMessage: string | undefined): Error | undefined {
  if (!error) return undefined;
  if (findChatRefusal(error)) return error;
  return refusedMessage ? new ChatRefusedError(refusedMessage) : error;
}

/**
 * What to tell the person when a question fails. The chat library wraps errors in its own, whose messages describe
 * streams, so only a refusal is shown as it is.
 */
export function chatErrorMessage(error: Error): string {
  return findChatRefusal(error)?.message ?? DEFAULT_ERROR;
}
