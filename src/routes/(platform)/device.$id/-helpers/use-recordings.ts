import { useCallback, useEffect, useState } from "react";

import type { DeviceDetail } from "#/lib/functions/facility";
import {
  getDeviceDetections,
  getDeviceRecordings,
  type RecordingRow,
  type VideoFrameRow,
} from "#/lib/functions/recordings";

interface Recordings {
  frames: VideoFrameRow[];
  recordings: RecordingRow[];
}

/** A camera's newest recordings, and the frames in which something was detected. */
export function useRecordings({ facilityId, id: deviceId }: Pick<DeviceDetail, "facilityId" | "id">) {
  const [data, setData] = useState<Recordings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCanceled = false;
    const query = { data: { deviceId, facilityId } };
    Promise.all([getDeviceRecordings(query), getDeviceDetections(query)])
      .then(([recordings, frames]) => {
        if (!isCanceled) setData({ frames, recordings });
      })
      .catch((error: unknown) => {
        if (!isCanceled) setError(error instanceof Error ? error.message : "Unable to load the recordings.");
      });
    return () => {
      isCanceled = true;
    };
  }, [attempt, deviceId, facilityId]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((value) => value + 1);
  }, []);

  return { data, error, retry };
}
