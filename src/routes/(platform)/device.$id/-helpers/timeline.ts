import { formatLabel } from "#/lib/format";
import type { RecordingRow, VideoFrameRow } from "#/lib/functions/recordings";

/** One recording's place on a timeline that joins them all. Positions are in seconds. */
export interface Segment {
  duration: number;
  end: number;
  recording: RecordingRow;
  start: number;
}

/** Joins the playable recordings into one timeline, oldest first. */
export function toSegments(recordings: RecordingRow[]): Segment[] {
  const segments: Segment[] = [];
  const playable = recordings.filter(({ durationSec }) => (durationSec ?? 0) > 0);
  for (const recording of playable.sort((a, b) => +new Date(a.startedAt) - +new Date(b.startedAt))) {
    const duration = recording.durationSec ?? 0;
    const start = segments.at(-1)?.end ?? 0;
    segments.push({ duration, end: start + duration, recording, start });
  }
  return segments;
}

/** The recording at a position of the timeline, and how far into it that is. */
export function locate(segments: Segment[], position: number): { index: number; offset: number } {
  const found = segments.findIndex(({ end }) => position < end);
  const index = found === -1 ? Math.max(0, segments.length - 1) : found;
  return { index, offset: Math.max(0, position - (segments[index]?.start ?? 0)) };
}

/** When a frame was filmed, or when it was saved if its recording is gone. */
export function frameTime(frame: VideoFrameRow, recordings: ReadonlyMap<string, RecordingRow>): Date {
  const recording = recordings.get(frame.segmentId);
  return recording ? new Date(new Date(recording.startedAt).getTime() + frame.atSec * 1000) : new Date(frame.createdAt);
}

/**
 * The frames of one recording. Plugins that share a workflow each save the same frame, so those become one with the
 * detections of all of them.
 */
export function framesOf(recordingId: string, frames: VideoFrameRow[]): VideoFrameRow[] {
  const byAsset = new Map<string, VideoFrameRow>();
  const keyOf = (item: VideoFrameRow["detections"][number]) =>
    [item.label, item.frameIndex, item.prediction?.detectionId, item.confidence].join(":");

  for (const frame of frames) {
    if (frame.segmentId !== recordingId) continue;
    const existing = byAsset.get(frame.assetId);
    if (!existing) {
      byAsset.set(frame.assetId, frame);
      continue;
    }
    const seen = new Set(existing.detections.map(keyOf));
    const added = frame.detections.filter((item) => !seen.has(keyOf(item)));
    byAsset.set(frame.assetId, { ...existing, detections: [...existing.detections, ...added] });
  }
  return [...byAsset.values()].sort((a, b) => a.atSec - b.atSec);
}

/** What was detected in a frame, such as "Person ×2, Truck". */
export function describeDetections(frame: VideoFrameRow): string {
  const counts = new Map<string, number>();
  for (const { label } of frame.detections) if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => formatLabel(label) + (count > 1 ? ` ×${count}` : "")).join(", ");
}
