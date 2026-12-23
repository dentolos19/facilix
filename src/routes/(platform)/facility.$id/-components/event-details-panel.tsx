import { AlertTriangleIcon, Maximize2Icon, VideoIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";

import { DetailList, type DetailRow } from "#/components/detail-list";
import { type DetectionBox, EvidenceImage } from "#/components/evidence-image";
import { SeverityBadge, severityStyle, StatusIcon } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "#/components/ui/dialog";
import {
  formatCount,
  formatDuration,
  formatExact,
  formatLabel,
  formatMeasurement,
  formatRelativeInline,
} from "#/lib/format";
import type { FacilityEventAttachmentRow, FacilityEventView } from "#/lib/functions/events";
import { cn } from "#/lib/utils";

import { DetailsPanel, DetailsSection } from "./details-panel";

const MAX_OCCURRENCES = 20;

/** The measured values worth showing, in this order. */
const VALUE_LABELS = {
  value: "Reading",
  threshold: "Limit",
  count: "Counted",
  confidence: "Confidence",
  matchedLabels: "Objects",
  detectionCount: "Detections",
  alertCount: "Alerts",
  durationSec: "Recording Length",
} as const;

const VALUE_KEYS = Object.keys(VALUE_LABELS) as (keyof typeof VALUE_LABELS)[];

const RESERVED_KEYS = new Set([
  "source",
  "assetId",
  "segmentId",
  "pluginId",
  "pluginName",
  "category",
  "alertKind",
  "description",
  "reason",
  "recommendedAction",
  "recommendedActions",
  "evidence",
  "incidentKey",
  "incidentSummary",
  "incidentSummarySource",
  "findings",
  "occurrenceCount",
  "firstSeen",
  "lastSeen",
  "sceneSummary",
  "operator",
  "sensorType",
  "status",
  "thresholdMode",
  "timestamp",
  "unit",
  ...VALUE_KEYS,
]);

export function EventDetailsPanel({
  event,
  onSelectDevice,
}: {
  event: FacilityEventView;
  onSelectDevice: (deviceId: string) => void;
}) {
  const primary =
    event.attachments.find((item) => item.kind === "video") ??
    event.attachments.find((item) => item.role === "primary") ??
    event.attachments[0] ??
    null;
  const [selectedId, setSelectedId] = useState(primary?.id ?? null);
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set());
  const [isZoomed, setIsZoomed] = useState(false);

  const selected = event.attachments.find((item) => item.id === selectedId) ?? primary;
  const hint = buildAttachmentContext(selected, event);
  const description = asText(event.data.description);
  const reason = asText(event.data.reason);
  const summary = event.data.incidentSummarySource === "ai" ? asText(event.data.incidentSummary) : null;
  const findings = buildFindings(event.data.findings);
  const actions = uniqueStrings([
    asText(event.data.recommendedAction) ?? "",
    ...toStringArray(event.data.recommendedActions),
    ...findings.map((finding) => finding.recommendedAction ?? ""),
  ]);
  const technicalData = Object.fromEntries(Object.entries(event.data).filter(([key]) => !RESERVED_KEYS.has(key)));
  const markFailed = (id: string) => setFailedIds((current) => new Set(current).add(id));

  const rows: DetailRow[] = [
    { label: "Device", value: event.deviceName },
    ...(event.zoneName ? [{ label: "Zone", value: event.zoneName }] : []),
    ...(event.occurrenceCount > 1
      ? [
          { label: "First Seen", value: formatExact(event.firstSeen) },
          { label: "Last Seen", value: formatExact(event.lastSeen) },
        ]
      : [{ label: "Recorded", value: formatExact(event.createdAt) }]),
    ...(asText(event.data.pluginName) ? [{ label: "Found By", value: asText(event.data.pluginName) }] : []),
    ...(description ? [{ label: "Looks For", value: description }] : []),
    ...buildValueRows(event.data),
    { isCode: true, label: "Event Type", value: event.type },
  ];

  return (
    <>
      <DetailsPanel
        action={
          event.deviceId ? (
            <Button onClick={() => onSelectDevice(event.deviceId!)} size="sm" variant="outline">
              Show {event.deviceType === "CCTV" ? "Camera" : "Device"}
            </Button>
          ) : null
        }
        badge={<SeverityBadge severity={event.severity} />}
        subtitle={
          <>
            {event.deviceName}, {formatRelativeInline(event.lastSeen)}
            {event.occurrenceCount > 1 ? `, seen ${event.occurrenceCount} times` : null}
          </>
        }
        title={event.message}
      >
        {event.attachments.length > 0 ? (
          <DetailsSection title="Evidence">
            <EventAttachmentViewer
              attachments={event.attachments}
              failedIds={failedIds}
              onAttachmentError={markFailed}
              onOpenZoom={() => setIsZoomed(true)}
              onSelectAttachment={setSelectedId}
              selectedAttachment={selected}
            />
            {hint ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : null}
          </DetailsSection>
        ) : null}

        {actions.length > 0 ? (
          <DetailsSection title="What to Do">
            <ul className="flex flex-col gap-1.5 text-sm md:text-xs">
              {actions.map((action) => (
                <li key={action}>{action}</li>
              ))}
            </ul>
          </DetailsSection>
        ) : null}

        {summary || reason ? (
          <DetailsSection title="What Happened">
            <div className="flex flex-col gap-2 text-sm leading-relaxed md:text-xs md:leading-relaxed">
              {reason ? <p>{reason}</p> : null}
              {summary ? (
                <p>
                  {summary} <span className="text-muted-foreground">(Written by AI)</span>
                </p>
              ) : null}
            </div>
          </DetailsSection>
        ) : null}

        {findings.length > 1 ? (
          <DetailsSection title="Findings">
            <ul className="flex flex-col gap-3 text-xs">
              {findings.map((finding, index) => {
                const style = severityStyle(finding.severity);
                return (
                  <li className="flex items-start gap-2" key={finding.key}>
                    <StatusIcon aria-label={style.label} style={style} />
                    <div>
                      <p className="font-medium">{finding.pluginName ?? `Finding ${index + 1}`}</p>
                      {finding.reason ? <p className="mt-0.5 text-muted-foreground">{finding.reason}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </DetailsSection>
        ) : null}

        <DetailsSection title="Details">
          <DetailList rows={rows} />
        </DetailsSection>

        {event.occurrenceCount > 1 ? (
          <DetailsSection title={`Seen ${event.occurrenceCount} Times`}>
            <ul className="divide-y text-xs">
              {event.occurrences.slice(0, MAX_OCCURRENCES).map((occurrence) => (
                <li className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0" key={occurrence.id}>
                  <span>{occurrence.message}</span>
                  <span className="text-muted-foreground">
                    {formatExact(occurrence.createdAt)}
                    {occurrence.attachments.length > 0
                      ? `, ${formatCount(occurrence.attachments.length, "evidence file")}`
                      : null}
                  </span>
                </li>
              ))}
            </ul>
            {event.occurrenceCount > MAX_OCCURRENCES ? (
              <p className="mt-2 text-xs text-muted-foreground">Only the latest {MAX_OCCURRENCES} are listed.</p>
            ) : null}
          </DetailsSection>
        ) : null}

        {Object.keys(technicalData).length > 0 ? (
          <details className="px-4 py-2 text-xs">
            <summary className="flex min-h-9 cursor-pointer items-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
              Show Raw Data
            </summary>
            <pre className="mb-2 overflow-x-auto bg-muted p-3 font-mono leading-relaxed" tabIndex={0}>
              {JSON.stringify(technicalData, null, 2)}
            </pre>
          </details>
        ) : null}
      </DetailsPanel>

      {selected?.kind === "image" ? (
        <EvidenceDialog
          attachment={selected}
          deviceName={event.deviceName}
          onError={() => markFailed(selected.id)}
          onOpenChange={setIsZoomed}
          open={isZoomed}
        />
      ) : null}
    </>
  );
}

function EvidenceDialog({
  attachment,
  deviceName,
  onError,
  onOpenChange,
  open,
}: {
  attachment: FacilityEventAttachmentRow;
  deviceName: string;
  onError: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  return (
    <Dialog
      onOpenChange={(next) => {
        setZoom(1);
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent className="flex h-[calc(100dvh-3rem-var(--concept-notice-height))] flex-col gap-3 sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Evidence From {deviceName}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto border bg-black" tabIndex={0}>
          <EventEvidenceImage
            alt={`Evidence from ${deviceName}`}
            attachment={attachment}
            className="mx-auto"
            imageClassName="block w-full"
            onError={onError}
            // Grows the box itself, so every part of a zoomed image can be scrolled to.
            style={{ width: `${zoom * 100}%` }}
          />
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button
            aria-label="Zoom out"
            disabled={zoom <= 1}
            onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
            size="icon-sm"
            variant="outline"
          >
            <ZoomOutIcon />
          </Button>
          <span aria-live="polite" className="w-12 text-center text-xs tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            aria-label="Zoom in"
            disabled={zoom >= 4}
            onClick={() => setZoom((value) => Math.min(4, value + 0.5))}
            size="icon-sm"
            variant="outline"
          >
            <ZoomInIcon />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EventAttachmentViewer({
  attachments,
  selectedAttachment,
  failedIds,
  onSelectAttachment,
  onOpenZoom,
  onAttachmentError,
}: {
  attachments: FacilityEventAttachmentRow[];
  selectedAttachment: FacilityEventAttachmentRow | null;
  failedIds: ReadonlySet<string>;
  onSelectAttachment: (id: string) => void;
  onOpenZoom: () => void;
  onAttachmentError: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video overflow-hidden border bg-black">
        {selectedAttachment && failedIds.has(selectedAttachment.id) ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-muted text-center text-xs text-muted-foreground">
            <AlertTriangleIcon aria-hidden className="size-5" />
            This evidence is no longer available.
          </div>
        ) : selectedAttachment?.kind === "video" ? (
          <video
            aria-label="Evidence video"
            className="size-full object-contain"
            controls
            onError={() => onAttachmentError(selectedAttachment.id)}
            playsInline
            preload="metadata"
            src={selectedAttachment.url}
          />
        ) : selectedAttachment ? (
          <>
            <EventEvidenceImage
              alt="Evidence with detected objects marked"
              attachment={selectedAttachment}
              className="size-full"
              imageClassName="size-full object-contain"
              onError={() => onAttachmentError(selectedAttachment.id)}
            />
            <Button
              aria-label="Enlarge the image"
              className="absolute top-2 right-2"
              onClick={onOpenZoom}
              size="icon-sm"
              variant="secondary"
            >
              <Maximize2Icon />
            </Button>
          </>
        ) : null}
      </div>

      {attachments.length > 1 ? (
        <div className="grid grid-cols-4 gap-2">
          {attachments.map((item, index) => {
            const isSelected = selectedAttachment?.id === item.id;
            return (
              <button
                aria-label={`Show ${item.kind} ${index + 1} of ${attachments.length}`}
                aria-pressed={isSelected}
                className={cn(
                  "flex aspect-video min-h-11 w-full items-center justify-center overflow-hidden border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected && "outline-2 outline-offset-1 outline-foreground",
                )}
                key={item.id}
                onClick={() => onSelectAttachment(item.id)}
                type="button"
              >
                {item.kind === "video" ? (
                  <VideoIcon aria-hidden className="size-4 text-muted-foreground" />
                ) : (
                  <img alt="" className="size-full object-cover" loading="lazy" src={item.url} />
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function EventEvidenceImage({
  attachment,
  alt,
  className,
  imageClassName,
  style,
  onError,
}: {
  attachment: FacilityEventAttachmentRow;
  alt: string;
  className?: string;
  imageClassName?: string;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const detections = useMemo((): DetectionBox[] => {
    const rawDetections = Array.isArray(attachment.metadata.detections)
      ? attachment.metadata.detections
      : Array.isArray(attachment.metadata.predictions)
        ? attachment.metadata.predictions
        : [];

    return rawDetections.flatMap((item) => {
      if (!isRecord(item)) return [];
      const box = getDetectionBox(item);
      if (!box) return [];
      const confidence = typeof item.confidence === "number" && Number.isFinite(item.confidence) ? item.confidence : 0;
      return [{ label: typeof item.label === "string" ? item.label : "detection", confidence, ...box }];
    });
  }, [attachment.metadata]);

  return (
    <EvidenceImage
      alt={alt}
      className={className}
      detections={detections}
      height={imageSize?.height ?? 0}
      imageClassName={imageClassName}
      onError={onError}
      onImageLoad={setImageSize}
      src={attachment.url}
      style={style}
      width={imageSize?.width ?? 0}
    />
  );
}

function getDetectionBox(item: Record<string, unknown>) {
  if (isRecord(item.box)) {
    const xmin = toFiniteNumber(item.box.xmin);
    const ymin = toFiniteNumber(item.box.ymin);
    const xmax = toFiniteNumber(item.box.xmax);
    const ymax = toFiniteNumber(item.box.ymax);
    if (xmin !== null && ymin !== null && xmax !== null && ymax !== null && xmax > xmin && ymax > ymin) {
      return { x: xmin, y: ymin, width: xmax - xmin, height: ymax - ymin };
    }
  }

  const prediction = isRecord(item.prediction) ? item.prediction : isRecord(item.detection) ? item.detection : null;
  if (!prediction) return null;

  const x = toFiniteNumber(prediction.x);
  const y = toFiniteNumber(prediction.y);
  const width = toFiniteNumber(prediction.width);
  const height = toFiniteNumber(prediction.height);
  if (x === null || y === null || width === null || height === null || width <= 0 || height <= 0) return null;

  return { x: x - width / 2, y: y - height / 2, width, height };
}

function buildAttachmentContext(
  attachment: FacilityEventAttachmentRow | null,
  event: FacilityEventView,
): string | null {
  const metadata = attachment?.metadata ?? {};
  const rawDetections = Array.isArray(metadata.detections)
    ? metadata.detections
    : Array.isArray(metadata.predictions)
      ? metadata.predictions
      : [];
  const detections: Record<string, unknown>[] = [];
  for (const detection of rawDetections) {
    if (isRecord(detection)) detections.push(detection);
  }
  const labels = uniqueStrings([
    ...toStringArray(metadata.labels),
    ...detections.map((detection) => detection.label).filter((label): label is string => typeof label === "string"),
    ...toStringArray(event.data.matchedLabels),
  ]);
  const confidenceValues = [
    toFiniteNumber(metadata.confidence),
    ...detections.map((detection) => toFiniteNumber(detection.confidence)),
  ].filter((value): value is number => value !== null);
  const confidence = confidenceValues.length > 0 ? Math.max(...confidenceValues) : null;
  const detectionCount = toFiniteNumber(metadata.detectionCount) ?? detections.length;
  const atSec = toFiniteNumber(metadata.atSec);
  const subject = labels.map((label) => formatLabel(label).toLowerCase()).join(", ");

  if (attachment?.kind !== "image") return subject ? `Watch for: ${subject}.` : null;

  const parts = [
    ...(detectionCount > 0
      ? [`${formatCount(detectionCount, "detection")} marked${subject ? ` (${subject})` : ""}`]
      : []),
    ...(confidence === null ? [] : [`up to ${Math.round(confidence * 100)}% confidence`]),
    ...(atSec === null ? [] : [`${formatDuration(atSec)} into the recording`]),
  ];
  return parts.length > 0 ? `${parts.join(", ")}.` : null;
}

function buildValueRows(data: Record<string, unknown>): DetailRow[] {
  const rows: DetailRow[] = [];
  for (const key of VALUE_KEYS) {
    const value = data[key];
    if (value === undefined || value === null || value === "") continue;
    rows.push({ label: VALUE_LABELS[key], value: formatValue(key, value, data) });
  }
  return rows;
}

interface EventFinding {
  key: string;
  pluginName: string | null;
  reason: string | null;
  recommendedAction: string | null;
  severity: FacilityEventView["severity"];
}

function buildFindings(value: unknown): EventFinding[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!isRecord(item)) return [];
    const severity = item.severity === "error" || item.severity === "warn" ? item.severity : "info";
    const pluginName = asText(item.pluginName);
    const reason = asText(item.reason);
    return [
      {
        key: `${asText(item.pluginId) ?? pluginName ?? "finding"}:${asText(item.alertKind) ?? "alert"}:${reason ?? "reason"}:${index}`,
        pluginName,
        reason,
        recommendedAction: asText(item.recommendedAction),
        severity,
      },
    ];
  });
}

function formatValue(key: keyof typeof VALUE_LABELS, value: unknown, data: Record<string, unknown>): string {
  if (typeof value === "number") {
    if (key === "confidence") return `${Math.round(value * 100)}%`;
    if (key === "durationSec") return formatDuration(value);
    if (key === "value" || key === "threshold") return formatMeasurement(value, asText(data.unit));
    return value.toLocaleString();
  }
  return Array.isArray(value) ? value.map((item) => formatLabel(String(item))).join(", ") : String(value);
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
