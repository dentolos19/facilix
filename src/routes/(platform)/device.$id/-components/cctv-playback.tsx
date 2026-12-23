import { FilmIcon, RefreshCwIcon } from "lucide-react";

import { StateMessage } from "#/components/state-message";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import type { DeviceDetail } from "#/lib/functions/facility";

import { toSegments } from "../-helpers/timeline";
import { useRecordings } from "../-helpers/use-recordings";
import { PlaybackPlayer } from "./playback-player";

export function CctvPlaybackTab({ device }: { device: DeviceDetail }) {
  const { data, error, retry } = useRecordings(device);

  if (error) {
    return (
      <StateMessage
        action={
          <Button onClick={retry} size="sm" variant="outline">
            <RefreshCwIcon data-icon="inline-start" />
            Try Again
          </Button>
        }
        description={error}
        icon={FilmIcon}
        title="Recordings Unavailable"
      />
    );
  }
  if (!data) return <RecordingsLoading />;

  const segments = toSegments(data.recordings);
  if (segments.length === 0) {
    return (
      <StateMessage
        description="Recordings appear here while monitoring is on."
        icon={FilmIcon}
        title="No Recordings Yet"
      />
    );
  }
  return <PlaybackPlayer frames={data.frames} segments={segments} />;
}

export function RecordingsLoading() {
  return (
    <div aria-label="Loading the recordings" className="flex flex-col gap-4 lg:flex-row" role="status">
      <Skeleton className="aspect-video max-h-[calc(100dvh-14rem)] w-full lg:flex-1" />
      <Skeleton className="h-64 lg:w-80" />
    </div>
  );
}
