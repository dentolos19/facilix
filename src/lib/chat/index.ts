import { toolDefinition } from "@tanstack/ai";
import { env } from "cloudflare:workers";
import { and, asc, count, desc, eq, getColumns, gte, inArray, like, lt, max, or } from "drizzle-orm";
import { z } from "zod";

import { DAILY_AI_MESSAGE, spendAiRequest } from "#/lib/ai-usage.server";
import { describeMedia } from "#/lib/ai.server";
import { assetUrl } from "#/lib/assets";
import type { UiMediaEntry, UiPayload } from "#/lib/chat/ui";
import { createDatabase, idList, schema } from "#/lib/database";
import { HttpError, logError } from "#/lib/http.server";
import type { JsonObject } from "#/lib/json";
import { isReporting, loadDeviceStatuses } from "#/lib/monitoring/device-status";
import { assessHealth } from "#/lib/monitoring/health";
import { withoutQuery } from "#/lib/monitoring/monitor";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";

const emptyInput = z.object({});

const getFacilityOverviewDefinition = toolDefinition({
  name: "get_facility_overview",
  description:
    "Get the facility name, configuration, zones, devices, device status, notes, and latest sensor readings. Use this first for broad facility questions.",
  inputSchema: emptyInput,
});

const searchFacilityEventsDefinition = toolDefinition({
  name: "search_facility_events",
  description:
    "Search recent facility events and alerts. Returns event details plus links and metadata for attached images or video.",
  inputSchema: z.object({
    query: z.string().max(160).optional().describe("Words to find in the event type or message"),
    severity: z.enum(["info", "warn", "error"]).optional(),
    deviceId: z.string().optional(),
    since: z.string().datetime().optional().describe("Only include events at or after this ISO timestamp"),
    before: z.string().datetime().optional().describe("Page through older events before this ISO timestamp"),
    limit: z.number().int().min(1).max(100).optional(),
  }),
});

const getSensorHistoryDefinition = toolDefinition({
  name: "get_sensor_history",
  description:
    "Read timestamped sensor measurements for the whole facility or one device, including status, battery, and signal.",
  inputSchema: z.object({
    deviceId: z.string().optional(),
    before: z.string().datetime().optional().describe("Page through older readings before this ISO timestamp"),
    limit: z.number().int().min(1).max(200).optional(),
  }),
});

const listFacilityMediaDefinition = toolDefinition({
  name: "list_facility_media",
  description:
    "List facility media that can be inspected: CCTV recordings, event attachments, and raw or annotated detection frames.",
  inputSchema: z.object({
    deviceId: z.string().optional(),
    before: z.string().datetime().optional().describe("Page through older media before this ISO timestamp"),
    limit: z.number().int().min(1).max(50).optional(),
  }),
});

const inspectFacilityMediaDefinition = toolDefinition({
  name: "inspect_facility_media",
  description:
    "Visually inspect one facility image or video by asset ID and answer a focused question about its contents. Call list_facility_media or search_facility_events first to obtain an asset ID.",
  inputSchema: z.object({
    assetId: z.string().min(1),
    question: z.string().min(1).max(1000),
  }),
});

async function getAssetMetadata(assetIds: string[]) {
  if (assetIds.length === 0) return new Map<string, { name: string; type: string; size: number }>();

  const db = createDatabase(env.DATABASE);
  const rows = await db
    .select({ id: schema.asset.id, name: schema.asset.name, type: schema.asset.type, size: schema.asset.size })
    .from(schema.asset)
    .where(inArray(schema.asset.id, idList(assetIds)));
  return new Map(rows.map((row) => [row.id, { name: row.name, type: row.type, size: row.size }]));
}

// Each inspection sends a whole image or video to the model, so one answer gets only a few.
const MAX_INSPECTIONS = 4;

/** Device settings for the assistant, without the key a sensor's URL can hold. */
function withoutSecrets(data: JsonObject): JsonObject {
  return typeof data.pullUrl === "string" ? { ...data, pullUrl: withoutQuery(data.pullUrl) } : data;
}

/** Runs a tool, and keeps internal errors out of the conversation. */
function safely<Input, Output>(tool: string, run: (input: Input) => Promise<Output>) {
  return async (input: Input): Promise<Output> => {
    try {
      return await run(input);
    } catch (error) {
      if (error instanceof HttpError) throw new Error(error.message, { cause: error });
      logError("chat_tool_failed", error, { tool });
      // oxlint-disable-next-line preserve-caught-error -- The assistant and the browser see what a tool throws.
      throw new Error("This information is temporarily unavailable.");
    }
  };
}

/** Creates the assistant's tools. Media inspections count toward the daily AI limit of the user who asked. */
export function createChatTools(facilityId: string, userId: string) {
  let inspections = 0;
  const getFacilityOverview = getFacilityOverviewDefinition.server(
    safely("get_facility_overview", async () => {
      const db = createDatabase(env.DATABASE);
      const [facilityRows, zones, deviceRows, sensorReadings, eventCounts, criticalCounts] = await Promise.all([
        db.select().from(schema.facility).where(eq(schema.facility.id, facilityId)).limit(1),
        db.select().from(schema.facilityZone).where(eq(schema.facilityZone.facilityId, facilityId)),
        db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, facilityId)),
        db
          // SQLite takes the other columns of a `max()` query from the row that holds the maximum.
          .select({ ...getColumns(schema.sensorReading), latest: max(schema.sensorReading.timestamp) })
          .from(schema.sensorReading)
          .where(eq(schema.sensorReading.facilityId, facilityId))
          .groupBy(schema.sensorReading.deviceId),
        db.select({ count: count() }).from(schema.facilityEvent).where(eq(schema.facilityEvent.facilityId, facilityId)),
        db
          .select({ count: count() })
          .from(schema.facilityEvent)
          .where(
            and(
              eq(schema.facilityEvent.facilityId, facilityId),
              eq(schema.facilityEvent.severity, "error"),
              gte(schema.facilityEvent.createdAt, new Date(Date.now() - 86_400_000)),
            ),
          ),
      ]);

      const facility = facilityRows[0];
      if (!facility) throw new HttpError(404, "Facility not found.");

      const monitoring = await loadMonitoringStatus(facilityId);
      const statuses = await loadDeviceStatuses(db, facilityId, deviceRows, monitoring);
      const devices = deviceRows.map((device) => ({ ...device, status: statuses.get(device.id) ?? "unknown" }));
      const latestReadingByDevice = new Map(sensorReadings.map((reading) => [reading.deviceId, reading]));

      const zoneNames = new Map(zones.map((zone) => [zone.id, zone.name]));
      const { healthScore, overallStatus } = assessHealth(
        devices.map((device) => device.status),
        criticalCounts[0]?.count ?? 0,
        monitoring,
      );
      const zoneNameOf = (device: (typeof devices)[number]) => zoneNames.get(device.zoneId ?? "") ?? null;
      const layout = new Map(facility.data?.items?.map((item) => [item.id, item]));
      const place = (id: string, width: number, height: number) => {
        const item = layout.get(id);
        return { x: item?.x ?? 0, y: item?.y ?? 0, width: item?.width ?? width, height: item?.height ?? height };
      };

      const ui: UiPayload[] = [
        {
          kind: "facility-summary",
          data: {
            facilityName: facility.name,
            zoneCount: zones.length,
            deviceCount: devices.length,
            onlineCount: devices.filter((device) => isReporting(device.status)).length,
            errorCount: devices.filter((device) => device.status === "error").length,
            offlineCount: devices.filter((device) => device.status === "offline").length,
            healthScore,
            overallStatus,
          },
        },
        {
          kind: "facility-map",
          data: {
            items: [
              ...zones.map(({ id, name }) => ({
                id,
                type: "Zone" as const,
                name,
                status: "active",
                ...place(id, 140, 90),
              })),
              ...devices.map(({ id, name, status, type }) => ({
                id,
                type: type as "CCTV" | "Sensor" | "Signal",
                name,
                status,
                ...place(id, 36, 36),
              })),
            ],
          },
        },
        {
          kind: "device-list",
          data: devices.map((device) => {
            const latest = latestReadingByDevice.get(device.id);
            return {
              id: device.id,
              name: device.name,
              type: device.type,
              status: device.status,
              zoneName: zoneNameOf(device),
              latestReading: latest ? { value: latest.value, unit: latest.unit } : null,
            };
          }),
        },
      ];

      return {
        facility: {
          id: facility.id,
          name: facility.name,
          status: overallStatus,
          monitoring,
          eventCount: eventCounts[0]?.count ?? 0,
          configuration: facility.data,
          settings: facility.settings,
          createdAt: facility.createdAt.toISOString(),
          updatedAt: facility.updatedAt.toISOString(),
        },
        zones: zones.map((zone) => ({
          id: zone.id,
          name: zone.name,
          notes: zone.notes,
          configuration: zone.data,
        })),
        devices: devices.map((device) => {
          const latest = latestReadingByDevice.get(device.id);
          return {
            id: device.id,
            name: device.name,
            type: device.type,
            status: device.status,
            zoneId: device.zoneId,
            zoneName: zoneNameOf(device),
            notes: device.notes,
            configuration: withoutSecrets(device.data),
            latestSensorReading: latest
              ? {
                  sensorType: latest.sensorType,
                  value: latest.value,
                  unit: latest.unit,
                  status: latest.status,
                  secondaryValue: latest.secondaryValue,
                  secondaryUnit: latest.secondaryUnit,
                  batteryPct: latest.batteryPct,
                  signalRssiDbm: latest.signalRssiDbm,
                  timestamp: latest.timestamp.toISOString(),
                }
              : null,
          };
        }),
        ui,
      };
    }),
  );

  const searchFacilityEvents = searchFacilityEventsDefinition.server(
    safely("search_facility_events", async ({ query, severity, deviceId, since, before, limit }) => {
      const db = createDatabase(env.DATABASE);
      const conditions = [eq(schema.facilityEvent.facilityId, facilityId)];
      if (severity) conditions.push(eq(schema.facilityEvent.severity, severity));
      if (deviceId) conditions.push(eq(schema.facilityEvent.deviceId, deviceId));
      if (since) conditions.push(gte(schema.facilityEvent.createdAt, new Date(since)));
      if (before) conditions.push(lt(schema.facilityEvent.createdAt, new Date(before)));
      if (query) {
        const pattern = `%${query}%`;
        conditions.push(or(like(schema.facilityEvent.type, pattern), like(schema.facilityEvent.message, pattern))!);
      }

      const events = await db
        .select()
        .from(schema.facilityEvent)
        .where(and(...conditions))
        .orderBy(desc(schema.facilityEvent.createdAt))
        .limit(limit ?? 30);

      const eventIds = events.map((event) => event.id);
      const attachments =
        eventIds.length === 0
          ? []
          : await db
              .select()
              .from(schema.eventAttachment)
              .where(inArray(schema.eventAttachment.eventId, idList(eventIds)))
              .orderBy(asc(schema.eventAttachment.sortOrder));
      const metadata = await getAssetMetadata(attachments.map((attachment) => attachment.assetId));
      const attachmentsByEvent = new Map<string, typeof attachments>();
      for (const attachment of attachments) {
        const current = attachmentsByEvent.get(attachment.eventId) ?? [];
        current.push(attachment);
        attachmentsByEvent.set(attachment.eventId, current);
      }

      const deviceRows =
        events.length === 0
          ? []
          : await db
              .select({ id: schema.facilityDevice.id, name: schema.facilityDevice.name })
              .from(schema.facilityDevice)
              .where(eq(schema.facilityDevice.facilityId, facilityId));
      const deviceNames = new Map(deviceRows.map((device) => [device.id, device.name]));
      const results = events.map((event) => ({
        id: event.id,
        deviceId: event.deviceId,
        deviceName: deviceNames.get(event.deviceId ?? "") ?? null,
        severity: event.severity,
        type: event.type,
        message: event.message,
        data: event.data,
        createdAt: event.createdAt.toISOString(),
        attachments: (attachmentsByEvent.get(event.id) ?? []).map((attachment) => ({
          assetId: attachment.assetId,
          kind: attachment.kind,
          variant: attachment.variant,
          role: attachment.role,
          metadata: attachment.metadata,
          media: metadata.get(attachment.assetId) ?? null,
          url: assetUrl(attachment.assetId),
        })),
      }));
      const cards = results.map(({ createdAt, deviceName, id, message, severity }) => ({
        id,
        deviceName,
        severity,
        message,
        createdAt,
      }));
      const ui: UiPayload[] = [{ kind: "event-list", data: { events: cards } }];
      return { count: results.length, events: results, ui };
    }),
  );

  const getSensorHistory = getSensorHistoryDefinition.server(
    safely("get_sensor_history", async ({ deviceId, before, limit }) => {
      const db = createDatabase(env.DATABASE);
      const conditions = [eq(schema.sensorReading.facilityId, facilityId)];
      if (deviceId) conditions.push(eq(schema.sensorReading.deviceId, deviceId));
      if (before) conditions.push(lt(schema.sensorReading.timestamp, new Date(before)));

      const [readings, devices] = await Promise.all([
        db
          .select()
          .from(schema.sensorReading)
          .where(and(...conditions))
          .orderBy(desc(schema.sensorReading.timestamp))
          .limit(limit ?? 50),
        db
          .select({ id: schema.facilityDevice.id, name: schema.facilityDevice.name })
          .from(schema.facilityDevice)
          .where(eq(schema.facilityDevice.facilityId, facilityId)),
      ]);
      const deviceNames = new Map(devices.map((device) => [device.id, device.name]));

      const readingsData = readings.map((reading) => ({
        deviceId: reading.deviceId,
        deviceName: deviceNames.get(reading.deviceId) ?? "Unknown device",
        sensorType: reading.sensorType,
        value: reading.value,
        unit: reading.unit,
        status: reading.status,
        secondaryValue: reading.secondaryValue,
        secondaryUnit: reading.secondaryUnit,
        batteryPct: reading.batteryPct,
        signalRssiDbm: reading.signalRssiDbm,
        source: reading.source,
        timestamp: reading.timestamp.toISOString(),
      }));

      const cards = readingsData.map(({ deviceId, deviceName, sensorType, timestamp, unit, value }) => ({
        deviceId,
        deviceName,
        sensorType,
        value,
        unit,
        timestamp,
      }));
      const ui: UiPayload[] = [{ kind: "sensor-history", data: { readings: cards } }];
      return { count: readingsData.length, readings: readingsData, ui };
    }),
  );

  const listFacilityMedia = listFacilityMediaDefinition.server(
    safely("list_facility_media", async ({ deviceId, before, limit }) => {
      const db = createDatabase(env.DATABASE);
      const rowLimit = limit ?? 20;
      const recordingConditions = [eq(schema.videoSegment.facilityId, facilityId)];
      const detectionConditions = [eq(schema.videoFrame.facilityId, facilityId)];
      const eventConditions = [eq(schema.facilityEvent.facilityId, facilityId)];
      if (deviceId) {
        recordingConditions.push(eq(schema.videoSegment.deviceId, deviceId));
        detectionConditions.push(eq(schema.videoFrame.deviceId, deviceId));
        eventConditions.push(eq(schema.facilityEvent.deviceId, deviceId));
      }
      if (before) {
        const beforeDate = new Date(before);
        recordingConditions.push(lt(schema.videoSegment.createdAt, beforeDate));
        detectionConditions.push(lt(schema.videoFrame.createdAt, beforeDate));
        eventConditions.push(lt(schema.eventAttachment.createdAt, beforeDate));
      }

      const [recordings, detections, eventMedia] = await Promise.all([
        db
          .select()
          .from(schema.videoSegment)
          .where(and(...recordingConditions))
          .orderBy(desc(schema.videoSegment.createdAt))
          .limit(rowLimit),
        db
          .select()
          .from(schema.videoFrame)
          .where(and(...detectionConditions))
          .orderBy(desc(schema.videoFrame.createdAt))
          .limit(rowLimit),
        db
          .select({
            eventId: schema.eventAttachment.eventId,
            deviceId: schema.facilityEvent.deviceId,
            assetId: schema.eventAttachment.assetId,
            kind: schema.eventAttachment.kind,
            variant: schema.eventAttachment.variant,
            role: schema.eventAttachment.role,
            metadata: schema.eventAttachment.metadata,
            createdAt: schema.eventAttachment.createdAt,
          })
          .from(schema.eventAttachment)
          .innerJoin(schema.facilityEvent, eq(schema.eventAttachment.eventId, schema.facilityEvent.id))
          .where(and(...eventConditions))
          .orderBy(desc(schema.eventAttachment.createdAt))
          .limit(rowLimit),
      ]);

      const assetIds = [
        ...recordings.map((row) => row.assetId),
        ...detections.map((row) => row.assetId),
        ...eventMedia.map((row) => row.assetId),
      ];
      const metadata = await getAssetMetadata(assetIds);
      const media = (assetId: string) => ({
        assetId,
        ...(metadata.get(assetId) ?? { name: "Unknown asset", type: "application/octet-stream", size: 0 }),
        url: assetUrl(assetId),
      });

      const card = (id: string, source: UiMediaEntry["source"], assetId: string, createdAt: Date) => {
        const { name, type, url } = media(assetId);
        const kind = type.startsWith("video/") ? "video" : type.startsWith("image/") ? "image" : "unknown";
        return { id, kind, source, name, url, createdAt: createdAt.toISOString() } satisfies UiMediaEntry;
      };
      const entries: UiMediaEntry[] = [
        ...recordings.map(({ assetId, durationSec, id, startedAt }) => ({
          ...card(id, "recording", assetId, startedAt),
          durationSec,
        })),
        ...detections.map(({ assetId, createdAt, id }) => card(`${id}-frame`, "detection", assetId, createdAt)),
        ...eventMedia.map(({ assetId, createdAt, eventId, kind }) => ({
          ...card(`event-${eventId}-${assetId}`, "event", assetId, createdAt),
          kind,
        })),
      ];
      const ui: UiPayload[] = [{ kind: "media-gallery", data: { entries } }];

      return {
        recordings: recordings.map((recording) => ({
          id: recording.id,
          deviceId: recording.deviceId,
          durationSec: recording.durationSec,
          startedAt: recording.startedAt.toISOString(),
          endedAt: recording.endedAt?.toISOString() ?? null,
          analysis: recording.data,
          media: media(recording.assetId),
        })),
        detectionFrames: detections.map((row) => ({
          id: row.id,
          deviceId: row.deviceId,
          segmentId: row.segmentId,
          pluginId: row.pluginId,
          outputName: row.outputName,
          frameIndex: row.frameIndex,
          atSec: row.atSec,
          detections: row.detections,
          image: row.image,
          frame: media(row.assetId),
        })),
        eventAttachments: eventMedia.map((attachment) => ({
          eventId: attachment.eventId,
          deviceId: attachment.deviceId,
          kind: attachment.kind,
          variant: attachment.variant,
          role: attachment.role,
          metadata: attachment.metadata,
          createdAt: attachment.createdAt.toISOString(),
          media: media(attachment.assetId),
        })),
        ui,
      };
    }),
  );

  const inspectFacilityMedia = inspectFacilityMediaDefinition.server(
    safely("inspect_facility_media", async ({ assetId, question }) => {
      if (++inspections > MAX_INSPECTIONS) {
        throw new HttpError(429, `Only ${MAX_INSPECTIONS} media files can be inspected per answer.`);
      }
      const db = createDatabase(env.DATABASE);
      const [recording, frame, attachment, assetRows] = await Promise.all([
        db
          .select({ id: schema.videoSegment.id })
          .from(schema.videoSegment)
          .where(and(eq(schema.videoSegment.facilityId, facilityId), eq(schema.videoSegment.assetId, assetId)))
          .limit(1),
        db
          .select({ id: schema.videoFrame.id })
          .from(schema.videoFrame)
          .where(and(eq(schema.videoFrame.facilityId, facilityId), eq(schema.videoFrame.assetId, assetId)))
          .limit(1),
        db
          .select({ id: schema.eventAttachment.id })
          .from(schema.eventAttachment)
          .innerJoin(schema.facilityEvent, eq(schema.eventAttachment.eventId, schema.facilityEvent.id))
          .where(and(eq(schema.facilityEvent.facilityId, facilityId), eq(schema.eventAttachment.assetId, assetId)))
          .limit(1),
        db.select().from(schema.asset).where(eq(schema.asset.id, assetId)).limit(1),
      ]);

      if (recording.length === 0 && frame.length === 0 && attachment.length === 0) {
        throw new HttpError(404, "That media asset does not belong to this facility.");
      }

      const asset = assetRows[0];
      if (!asset) throw new HttpError(404, "Media metadata was not found.");
      if (asset.size > 30 * 1024 * 1024) {
        return {
          status: "too_large",
          message: "This media file is larger than the 30 MB inspection limit.",
          asset: { id: asset.id, name: asset.name, type: asset.type, size: asset.size },
        };
      }

      const object = await env.BUCKET.get(assetId);
      if (!object) throw new HttpError(404, "The media file is missing from storage.");
      const bytes = await object.bytes();
      const prompt = `This media belongs to a monitored facility. Answer the user's focused question using only what is visible or audible in the media. Distinguish direct observations from uncertainty.\n\nQuestion: ${question}`;
      const inspectable = asset.type.startsWith("video/") || asset.type.startsWith("image/");
      if (inspectable && !(await spendAiRequest(env.DATABASE, userId))) throw new HttpError(429, DAILY_AI_MESSAGE);
      const answer = inspectable ? await describeMedia(bytes, asset.type, prompt, { maxTokens: 800 }) : null;

      const result = {
        status: answer ? "inspected" : inspectable ? "no_answer" : "unsupported",
        answer:
          answer ??
          (inspectable
            ? "The inspection gave no answer this time. The file itself can be inspected, so trying again may work."
            : `Media type ${asset.type} cannot be visually inspected, but its metadata is available to the assistant.`),
        asset: { id: asset.id, name: asset.name, type: asset.type, size: asset.size, url: assetUrl(asset.id) },
      };
      if (!answer) return result;

      const card = { assetName: asset.name, assetType: asset.type, assetUrl: assetUrl(asset.id), answer };
      const ui: UiPayload[] = [{ kind: "media-inspection", data: card }];
      return { ...result, ui };
    }),
  );

  return [getFacilityOverview, searchFacilityEvents, getSensorHistory, listFacilityMedia, inspectFacilityMedia];
}
