import type { EventAttachmentRow, FacilityEventRow } from "#/lib/functions/events";
import { isRecord, type JsonValue } from "#/lib/json";

/** An event with the device and zone it belongs to. */
interface LocatedEvent extends FacilityEventRow {
  deviceName: string;
  deviceType: string;
  zoneName?: string;
}

/** An event, together with the repeats of the same cause around it. */
export interface Incident extends LocatedEvent {
  occurrenceCount: number;
  firstSeen: Date;
  lastSeen: Date;
  occurrences: FacilityEventRow[];
}

const INCIDENT_WINDOW_MS = 10 * 60 * 1000;

/** Joins the events of one cause at one device, as long as each came within ten minutes of the next. Newest first. */
export function groupIncidents(events: LocatedEvent[]): Incident[] {
  const grouped: Incident[] = [];
  const activeGroups = new Map<string, Incident>();

  for (const event of events) {
    const candidate: Incident = {
      ...event,
      occurrenceCount: 1,
      firstSeen: event.createdAt,
      lastSeen: event.createdAt,
      occurrences: [event],
    };
    const incidentKey = getIncidentKey(event);
    if (!incidentKey) {
      grouped.push(candidate);
      continue;
    }

    const key = `${event.deviceId ?? "facility"}:${incidentKey}`;
    const existing = activeGroups.get(key);
    const withinWindow = existing && existing.firstSeen.getTime() - event.createdAt.getTime() <= INCIDENT_WINDOW_MS;

    if (!existing || !withinWindow) {
      grouped.push(candidate);
      activeGroups.set(key, candidate);
      continue;
    }

    existing.id = event.id;
    existing.occurrenceCount += 1;
    existing.firstSeen = event.createdAt;
    existing.occurrences.push(event);
    existing.severity = higherSeverity(existing.severity, event.severity);
    existing.attachments = deduplicateAttachments([...existing.attachments, ...event.attachments]);
  }

  return grouped.map((event) => {
    if (event.type !== "cctv:detection:alert") return event;
    const summary = compileIncidentSummary(event.occurrences);
    const findings = uniqueJsonValues(event.occurrences.flatMap((occurrence) => extractEventFindings(occurrence)));
    return {
      ...event,
      data: {
        ...event.data,
        ...(findings.length > 0 ? { findings } : {}),
        incidentSummary: summary.text,
        incidentSummarySource: summary.source,
        occurrenceCount: event.occurrenceCount,
        firstSeen: event.firstSeen.toISOString(),
        lastSeen: event.lastSeen.toISOString(),
      },
    };
  });
}

function extractEventFindings(event: FacilityEventRow): JsonValue[] {
  if (Array.isArray(event.data.findings)) return event.data.findings;
  return [
    {
      pluginId: typeof event.data.pluginId === "string" ? event.data.pluginId : null,
      pluginName: typeof event.data.pluginName === "string" ? event.data.pluginName : null,
      category: typeof event.data.category === "string" ? event.data.category : null,
      alertKind: typeof event.data.alertKind === "string" ? event.data.alertKind : null,
      description: typeof event.data.description === "string" ? event.data.description : null,
      reason: typeof event.data.reason === "string" ? event.data.reason : event.message,
      recommendedAction: typeof event.data.recommendedAction === "string" ? event.data.recommendedAction : null,
      severity: event.severity,
    },
  ];
}

/** Repeated by the monitor on every check while the cause lasts. */
export const REPEATED_TYPES = new Set(["cctv:segment:error", "sensor:alert", "sensor:error"]);

function getIncidentKey(event: FacilityEventRow): string | null {
  if (REPEATED_TYPES.has(event.type)) return event.type;
  if (event.type !== "cctv:detection:alert") return null;
  if (typeof event.data.incidentKey === "string" && event.data.incidentKey.length > 0) {
    return event.data.incidentKey;
  }

  const labels = Array.isArray(event.data.matchedLabels)
    ? event.data.matchedLabels.filter((label): label is string => typeof label === "string").sort()
    : [];
  return [
    typeof event.data.pluginId === "string" ? event.data.pluginId : "unknown-plugin",
    typeof event.data.alertKind === "string" ? event.data.alertKind : "alert",
    labels.join(","),
    typeof event.data.reason === "string" ? event.data.reason : event.message,
  ].join(":");
}

function compileIncidentSummary(events: FacilityEventRow[]): { text: string; source: "ai" | "compiled" } {
  const aiSummaries = [
    ...new Set(
      events
        .map((event) => event.data.sceneSummary)
        .filter((summary): summary is string => typeof summary === "string" && summary.length > 0),
    ),
  ];
  const occurrenceText = events.length > 1 ? ` This pattern appeared in ${events.length} related observations.` : "";
  if (aiSummaries.length > 0) return { text: `${aiSummaries.join(" ")}${occurrenceText}`, source: "ai" };

  const reasons = [
    ...new Set(
      events
        .flatMap((event) => {
          if (Array.isArray(event.data.findings)) {
            return event.data.findings.flatMap((finding) =>
              isRecord(finding) && typeof finding.reason === "string" ? [finding.reason] : [],
            );
          }
          return typeof event.data.reason === "string" ? [event.data.reason] : [];
        })
        .filter(Boolean),
    ),
  ];
  const prefix =
    events.length > 1 ? `${events.length} related CCTV observations were grouped.` : "CCTV evidence was recorded.";
  return { text: reasons.length > 0 ? `${prefix} ${reasons.join(" ")}` : prefix, source: "compiled" };
}

function deduplicateAttachments(attachments: EventAttachmentRow[]): EventAttachmentRow[] {
  const byAsset = new Map<string, EventAttachmentRow>();
  for (const attachment of attachments) {
    const key = `${attachment.assetId}:${attachment.variant}`;
    if (!byAsset.has(key)) byAsset.set(key, attachment);
  }
  return [...byAsset.values()].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "video" ? -1 : 1;
    return left.sortOrder - right.sortOrder;
  });
}

function uniqueJsonValues<T>(values: T[]): T[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = JSON.stringify(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function higherSeverity(
  left: FacilityEventRow["severity"],
  right: FacilityEventRow["severity"],
): FacilityEventRow["severity"] {
  const rank = { info: 0, warn: 1, error: 2 } as const;
  return rank[right] > rank[left] ? right : left;
}
