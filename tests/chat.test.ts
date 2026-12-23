import { expect, test } from "bun:test";

import { chatErrorMessage, ChatRefusedError, resolveChatError } from "#/lib/chat/errors";

test("a refused question says why, and any other failure hides the library's own message", () => {
  const refusal = new ChatRefusedError("Too many messages. Wait a minute and try again.");
  expect(chatErrorMessage(refusal)).toBe(refusal.message);
  expect(chatErrorMessage(new Error("Stream response body read failed", { cause: refusal }))).toBe(refusal.message);
  expect(chatErrorMessage(new Error("Stream response body read failed"))).toStartWith("The answer did not arrive.");

  // `@tanstack/ai-client` turns a rejected stream into a RUN_ERROR whose error drops `cause`.
  const resolved = resolveChatError(new Error("Stream response body read failed"), refusal.message);
  expect(resolved && chatErrorMessage(resolved)).toBe(refusal.message);
  expect(resolveChatError(undefined, refusal.message)).toBeUndefined();
});
