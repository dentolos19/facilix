import { createMiddleware } from "@tanstack/react-start";

import { HttpError, logError } from "#/lib/http.server";

/**
 * Keeps internal errors on the server. The browser receives whatever a server function throws, and a database error
 * holds the statement and its values, so only an `HttpError` keeps its message.
 */
export const handleErrors = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  try {
    return await next();
  } catch (error) {
    // oxlint-disable-next-line preserve-caught-error -- A cause would reach the browser with the error.
    if (error instanceof HttpError) throw new Error(error.message);
    logError("server_function_failed", error, { function: serverFnMeta.name });
    // oxlint-disable-next-line preserve-caught-error -- A cause would reach the browser with the error.
    throw new Error("Unable to complete the request. Please try again.");
  }
});
