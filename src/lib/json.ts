/** Recursive JSON value type used by device/zone JSON `data` columns. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A plain JSON object — the typical shape of `data` columns. */
export type JsonObject = { [key: string]: JsonValue };
