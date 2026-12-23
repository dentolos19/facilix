/** Whether a reading is above a device's threshold. A threshold of zero is off. */
export function isAboveThreshold(value: number, threshold: unknown): boolean {
  const limit = Number(threshold);
  return Number.isFinite(limit) && limit > 0 && value > limit;
}
