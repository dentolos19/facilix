import { type createDatabase, schema } from "#/lib/database";
import type { JsonObject } from "#/lib/json";
import { createLogger } from "#/lib/logs";

const log = createLogger("monitoring-history");

function toJsonObject(value: Record<string, unknown>): JsonObject {
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

/** Where events are broadcast: the Observer itself, or a stub of it. */
export interface EventSink {
  recordEvent(deviceId: string, type: string, data: string): Promise<unknown>;
}

export type EventAttachmentInput = Pick<
  typeof schema.eventAttachment.$inferSelect,
  "assetId" | "kind" | "role" | "sortOrder" | "variant"
> & { metadata: Record<string, unknown> };

export type SensorReadingInput = Omit<typeof schema.sensorReading.$inferInsert, "createdAt" | "id">;

/**
 * Records an event in D1 and broadcasts it through the Observer to everyone who watches the facility. A failure is
 * logged and never thrown, so monitoring goes on.
 */
export async function recordEvent(
  db: ReturnType<typeof createDatabase>,
  observer: EventSink,
  facilityId: string,
  deviceId: string | null,
  type: string,
  severity: "info" | "warn" | "error",
  message: string,
  data: Record<string, unknown> = {},
  attachments: EventAttachmentInput[] = [],
): Promise<void> {
  const id = crypto.randomUUID();

  try {
    await db.insert(schema.facilityEvent).values({
      id,
      facilityId,
      deviceId,
      severity,
      type,
      message,
      data: toJsonObject(data),
    });
  } catch (err) {
    log.error("event_insert_failed", { error: err, facilityId, type });
    return;
  }

  // Attachments are optional evidence. A bad or stale asset reference must
  // not drop the event itself.
  if (attachments.length > 0) {
    try {
      const rows = attachments.map((attachment) => ({
        ...attachment,
        eventId: id,
        metadata: toJsonObject(attachment.metadata),
      }));
      // A row binds nine parameters, and D1 allows 100 per statement.
      for (let i = 0; i < rows.length; i += 10) {
        await db
          .insert(schema.eventAttachment)
          .values(rows.slice(i, i + 10))
          .onConflictDoNothing();
      }
    } catch (err) {
      log.error("event_attachment_insert_failed", {
        error: err,
        eventId: id,
        attachmentCount: attachments.length,
      });
    }
  }

  try {
    await observer.recordEvent(deviceId ?? facilityId, type, JSON.stringify({ level: severity, message, ...data }));
  } catch (err) {
    log.error("event_broadcast_failed", { error: err, deviceId, type });
  }
}

/** Keeps a sensor reading for the history and the latest value. A failure is logged and never thrown. */
export async function recordSensorReading(
  db: ReturnType<typeof createDatabase>,
  reading: SensorReadingInput,
): Promise<void> {
  try {
    await db.insert(schema.sensorReading).values(reading);
  } catch (err) {
    log.error("sensor_reading_insert_failed", {
      error: err,
      facilityId: reading.facilityId,
      deviceId: reading.deviceId,
    });
  }
}
