import { env } from "cloudflare:workers";

import { logError } from "#/lib/http.server";

import type { MonitoringStatus } from "./types";

/** Whether a facility's Observer is monitoring it, or `error` when the Observer cannot say. */
export async function loadMonitoringStatus(facilityId: string): Promise<MonitoringStatus> {
  try {
    return await env.OBSERVER.getByName(facilityId).getMonitoringStatus();
  } catch (error) {
    logError("monitoring_status_failed", error, { facilityId });
    return "error";
  }
}
