import { FilmIcon, Loader2Icon, VideoIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import type { DeviceDetail } from "#/lib/functions/facility";
import {
  getDeviceDetections,
  getDeviceRecordings,
  type RecordingRow,
  type VideoFrameRow,
} from "#/lib/functions/recordings";

import { PlaybackPlayer } from "./playback-player";

export function CctvPlaybackTab({ device }: { device: DeviceDetail }) {
  const [recordings, setRecordings] = useState<RecordingRow[]>([]);
  const [detections, setDetections] = useState<VideoFrameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [rows, preds] = await Promise.all([
          getDeviceRecordings({ data: { facilityId: device.facilityId, deviceId: device.id } }),
          getDeviceDetections({ data: { facilityId: device.facilityId, deviceId: device.id } }),
        ]);
        if (!cancelled) {
          setRecordings(rows);
          setDetections(preds);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load the recordings.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [device.facilityId, device.id, attempt]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <VideoIcon className="size-8 text-muted-foreground/30" />
        <p className="text-xs text-muted-foreground">{error}</p>
        <Button onClick={() => setAttempt((value) => value + 1)} size="sm" variant="outline">
          Try Again
        </Button>
      </div>
    );
  }

  if (recordings.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <FilmIcon className="size-8 text-muted-foreground/30" />
        <p className="text-xs text-muted-foreground">No recordings available for this device.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PlaybackPlayer className="h-full" detections={detections} recordings={recordings} />
    </div>
  );
}
