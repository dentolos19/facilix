import { PauseIcon, PlayIcon, RefreshCwIcon, ScanSearchIcon, SkipBackIcon, SkipForwardIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { StateMessage } from "#/components/state-message";
import { Button } from "#/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { formatCount, formatExact, formatLabel, formatMoment } from "#/lib/format";
import type { DeviceDetail } from "#/lib/functions/facility";
import type { RecordingRow, VideoFrameRow } from "#/lib/functions/recordings";
import { getPlugin } from "#/lib/monitoring/plugins";
import { cn } from "#/lib/utils";

import { describeDetections, frameTime } from "../-helpers/timeline";
import { useRecordings } from "../-helpers/use-recordings";
import { RecordingsLoading } from "./cctv-playback";
import { DetectionFrame } from "./detection-frame";

const ALL_PLUGINS = "all";
const FRAME_MS = 1000;

export function CctvDetectionsTab({ device }: { device: DeviceDetail }) {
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
        icon={ScanSearchIcon}
        title="Detections Unavailable"
      />
    );
  }
  if (!data) return <RecordingsLoading />;
  if (data.frames.length === 0) {
    return (
      <StateMessage
        description="Frames appear here when a plugin of this camera detects something in a recording."
        icon={ScanSearchIcon}
        title="No Detections Yet"
      />
    );
  }
  return <DetectionViewer frames={data.frames} recordings={data.recordings} />;
}

interface TimedFrame {
  frame: VideoFrameRow;
  time: Date;
}

/** Steps through the frames in which something was detected, starting with the newest. */
function DetectionViewer({ frames, recordings }: { frames: VideoFrameRow[]; recordings: RecordingRow[] }) {
  const timed = useMemo(() => {
    const byId = new Map(recordings.map((recording) => [recording.id, recording]));
    return frames
      .map((frame): TimedFrame => ({ frame, time: frameTime(frame, byId) }))
      .sort(
        (a, b) => +a.time - +b.time || a.frame.frameIndex - b.frame.frameIndex || a.frame.id.localeCompare(b.frame.id),
      );
  }, [frames, recordings]);
  const plugins = useMemo(
    () =>
      [...new Set(frames.map(({ pluginId }) => pluginId))]
        .map((id) => ({ id, name: getPlugin(id)?.name ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [frames],
  );

  const [pluginId, setPluginId] = useState(ALL_PLUGINS);
  const shown = pluginId === ALL_PLUGINS ? timed : timed.filter(({ frame }) => frame.pluginId === pluginId);
  const last = shown.length - 1;
  const [index, setIndex] = useState(last);
  const [isPlaying, setIsPlaying] = useState(false);
  const { frame, time } = shown[Math.min(index, last)];
  const description = describeDetections(frame, formatLabel);

  const goTo = useCallback(
    (next: number) => {
      setIsPlaying(false);
      setIndex(Math.min(Math.max(0, next), last));
    },
    [last],
  );

  const togglePlay = useCallback(() => {
    if (!isPlaying && index >= last) setIndex(0);
    setIsPlaying(!isPlaying);
  }, [index, isPlaying, last]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => {
      setIndex(index + 1);
      if (index + 1 >= last) setIsPlaying(false);
    }, FRAME_MS);
    return () => clearTimeout(timer);
  }, [index, isPlaying, last]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [role=tablist], [role=combobox], [role=listbox]")
      ) {
        return;
      }
      if (event.key === " " && target instanceof HTMLButtonElement) return;
      if (event.key === "ArrowLeft") goTo(index - 1);
      else if (event.key === "ArrowRight") goTo(index + 1);
      else if (event.key === " " || event.key === "k") togglePlay();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, index, togglePlay]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm">
          <span className="font-medium">
            {plugins.length === 1
              ? plugins[0].name
              : pluginId === ALL_PLUGINS
                ? "All Plugins"
                : getPlugin(pluginId)?.name}
          </span>
          <span className="text-muted-foreground">, {formatCount(shown.length, "frame")}</span>
        </p>
        {plugins.length > 1 ? (
          <Select
            onValueChange={(next) => {
              setPluginId(next);
              setIsPlaying(false);
              setIndex(timed.filter(({ frame }) => next === ALL_PLUGINS || frame.pluginId === next).length - 1);
            }}
            value={pluginId}
          >
            <SelectTrigger aria-label="Plugin" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ALL_PLUGINS}>All Plugins</SelectItem>
                {plugins.map(({ id, name }) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <div className="border bg-card">
        <DetectionFrame
          alt={`${description || "Nothing"} at ${formatExact(time)}`}
          className="aspect-video max-h-[calc(100dvh-28rem)] min-h-48 w-full bg-black"
          frame={frame}
        />
        <div className="flex flex-col gap-1 border-t px-3 py-2">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs">
            <span className="text-sm font-medium">{description || "Nothing detected"}</span>
            <time className="font-mono text-muted-foreground tabular-nums">{formatExact(time)}</time>
          </p>
          <input
            aria-label="Frame"
            aria-valuetext={`Frame ${index + 1} of ${shown.length}, ${formatExact(time)}`}
            className="h-6 w-full cursor-pointer accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default pointer-coarse:h-11"
            disabled={last === 0}
            max={shown.length}
            min={1}
            onChange={(event) => goTo(event.target.valueAsNumber - 1)}
            type="range"
            value={index + 1}
          />
          <div className="flex items-center gap-1">
            <Button
              aria-label={isPlaying ? "Pause" : "Play the frames"}
              disabled={last === 0}
              onClick={togglePlay}
              size="icon"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              variant="ghost"
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </Button>
            <Button
              aria-label="Previous frame"
              disabled={index === 0}
              onClick={() => goTo(index - 1)}
              size="icon"
              title="Previous frame (←)"
              variant="ghost"
            >
              <SkipBackIcon />
            </Button>
            <Button
              aria-label="Next frame"
              disabled={index >= last}
              onClick={() => goTo(index + 1)}
              size="icon"
              title="Next frame (→)"
              variant="ghost"
            >
              <SkipForwardIcon />
            </Button>
            <span className="ml-1 font-mono text-xs text-muted-foreground tabular-nums">
              {index + 1} / {shown.length}
            </span>
          </div>
        </div>
      </div>

      <FrameStrip frames={shown} index={index} onSelect={goTo} />
    </div>
  );
}

function FrameStrip({
  frames,
  index,
  onSelect,
}: {
  frames: TimedFrame[];
  index: number;
  onSelect: (index: number) => void;
}) {
  const stripRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const strip = stripRef.current;
    const item = strip?.querySelector<HTMLElement>("[aria-current=true]");
    if (strip && item) strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.clientWidth) / 2;
  }, [frames.length, index]);

  return (
    <ul aria-label="Frames" className="relative flex gap-2 overflow-x-auto p-0.5 pb-3" ref={stripRef}>
      {frames.map(({ frame, time }, position) => {
        const isCurrent = position === index;
        return (
          <li className="shrink-0" key={frame.id}>
            <button
              aria-current={isCurrent}
              className={cn(
                "w-36 border bg-card text-left outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring",
                isCurrent && "border-foreground ring-1 ring-foreground",
              )}
              onClick={() => onSelect(position)}
              type="button"
            >
              <img
                alt=""
                className="aspect-video w-full bg-black object-contain"
                decoding="async"
                loading="lazy"
                src={`/assets/${encodeURIComponent(frame.assetId)}`}
              />
              <span className="block truncate px-2 pt-1 text-[11px]">
                {describeDetections(frame, formatLabel) || "Nothing detected"}
              </span>
              <time className="block px-2 pb-1 text-[11px] text-muted-foreground tabular-nums">
                {formatMoment(time)}
              </time>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
