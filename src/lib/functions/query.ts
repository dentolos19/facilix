import { HttpError } from "#/lib/http.server";

/** The row limit of a query. Requests carry whatever a client sent, so anything unusable falls back. */
export function rowLimit(value: unknown, fallback: number, max: number): number {
  const limit = Math.floor(Number(value ?? fallback));
  return Number.isFinite(limit) ? Math.min(Math.max(1, limit), max) : fallback;
}

/** The time a page of results ends before. */
export function cursorDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, "The date is not valid.");
  return date;
}
