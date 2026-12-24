import {
  MaximizeIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SkipBackIcon,
  SkipForwardIcon,
  VideoOffIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { toggleFullscreen } from "#/components/cctv-player";
import { severityStyle, StatusIcon } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { assetUrl } from "#/lib/assets";
import { formatCount, formatDuration, formatExact, formatLabel, formatMoment } from "#/lib/format";
import type { VideoFrameRow } from "#/lib/functions/recordings";
import { cn } from "#/lib/utils";

import { describeDetections, framesOf, locate, type Segment } from "../-helpers/timeline";
import { DetectionFrame } from "./detection-frame";
import { DeviceColumns, SidebarSection } from "./device-details";

type PlayerState = "loading" | "playing" | "paused" | "error" | "ended";

const SPEEDS = [0.5, 1, 1.5, 2];
const SKIP_SEC = 10;

/** A position as a clock, such as "4:05" and "1:04:05". */
function formatClock(position: number): string {
  const total = Math.floor(position);
  const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const [first, ...rest] = parts[0] > 0 ? parts : parts.slice(1);
  return [first, ...rest.map((part) => String(part).padStart(2, "0"))].join(":");
}

/** Plays a camera's recordings as one timeline, starting with the newest. */
export function PlaybackPlayer({ frames, segments }: { frames: VideoFrameRow[]; segments: Segment[] }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  /** Where to start in a recording that is still loading. */
  const pendingOffsetRef = useRef<number | null>(null);

  const [state, setState] = useState<PlayerState>("loading");
  const [index, setIndex] = useState(segments.length - 1);
  const [position, setPosition] = useState(segments[segments.length - 1].start);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);

  const segment = segments[index];
  const { recording } = segment;
  const total = segments[segments.length - 1].end;
  const isPlaying = state === "playing";

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setState("loading");
    video.src = assetUrl(recording.assetId);
    video.load();
    // The browser may refuse to start without a click. The player then stays paused.
    video.play().catch(() => {});
    // Two recordings of a simulated camera can share one file, so each recording loads again.
  }, [recording.assetId, recording.id]);

  const seekTo = useCallback(
    (target: number) => {
      const video = videoRef.current;
      if (!video) return;
      const next = Math.min(Math.max(0, target), total);
      const { index: nextIndex, offset } = locate(segments, next);
      setPosition(next);
      if (nextIndex !== index) {
        pendingOffsetRef.current = offset;
        setIndex(nextIndex);
      } else if (video.readyState === HTMLMediaElement.HAVE_NOTHING) {
        pendingOffsetRef.current = offset;
      } else {
        video.currentTime = offset;
        if (state === "ended") video.play().catch(() => {});
      }
    },
    [index, segments, state, total],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (state === "ended") seekTo(segment.start);
    else if (video.paused) video.play().catch(() => {});
    else video.pause();
  }, [seekTo, segment.start, state]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [role=tablist], [role=dialog]")) {
        return;
      }
      // A focused button already handles Space itself.
      if (event.key === " " && target instanceof HTMLButtonElement) return;
      const actions: Record<string, () => void> = {
        " ": togglePlay,
        ArrowLeft: () => seekTo(position - SKIP_SEC),
        ArrowRight: () => seekTo(position + SKIP_SEC),
        f: () => toggleFullscreen(frameRef.current, videoRef.current),
        k: togglePlay,
        m: () => setIsMuted((value) => !value),
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [position, seekTo, togglePlay]);

  return (
    <DeviceColumns
      aside={
        <div className="divide-y border bg-card">
          <RecordingList currentIndex={index} onSelect={(next) => seekTo(segments[next].start)} segments={segments} />
          <RecordingDetails frames={frames} onSeek={(offset) => seekTo(segment.start + offset)} segment={segment} />
        </div>
      }
    >
      <div className="flex flex-col border bg-card" ref={frameRef}>
        <div className="relative aspect-video max-h-[calc(100dvh-18rem)] min-h-48 w-full bg-black in-[:fullscreen]:max-h-none in-[:fullscreen]:min-h-0 in-[:fullscreen]:flex-1">
          <video
            aria-label="Recording"
            className="size-full object-contain"
            crossOrigin="anonymous"
            muted={isMuted}
            onCanPlay={({ currentTarget: video }) => setState(video.paused ? "paused" : "playing")}
            onClick={togglePlay}
            onEnded={() => {
              if (index < segments.length - 1) setIndex(index + 1);
              else setState("ended");
            }}
            onError={() => setState("error")}
            onLoadedMetadata={({ currentTarget: video }) => {
              if (pendingOffsetRef.current !== null) video.currentTime = pendingOffsetRef.current;
              pendingOffsetRef.current = null;
              video.playbackRate = speed;
            }}
            onPause={({ currentTarget: video }) => {
              if (!video.ended) setState("paused");
            }}
            onPlaying={() => setState("playing")}
            onTimeUpdate={({ currentTarget: video }) => {
              if (pendingOffsetRef.current === null) setPosition(segment.start + video.currentTime);
            }}
            onWaiting={() => setState("loading")}
            playsInline
            preload="metadata"
            ref={videoRef}
          />
          <time className="pointer-events-none absolute top-2 left-2 bg-black/70 px-2 py-1 font-mono text-xs text-white tabular-nums">
            {formatExact(new Date(recording.startedAt).getTime() + (position - segment.start) * 1000)}
          </time>
          {state === "loading" ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-white">
              <Spinner className="size-6" />
            </div>
          ) : null}
          {state === "error" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted text-xs text-muted-foreground">
              <VideoOffIcon aria-hidden className="size-5" />
              This recording is unavailable. Choose another one.
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-1 border-t px-2 py-2 sm:px-3">
          <div className="flex items-center gap-3">
            <input
              aria-label="Position"
              aria-valuetext={`${formatClock(position)} of ${formatClock(total)}`}
              className="h-6 min-w-0 flex-1 cursor-pointer accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              max={Math.ceil(total)}
              min={0}
              onChange={(event) => seekTo(event.target.valueAsNumber)}
              step={1}
              type="range"
              value={Math.round(position)}
            />
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {formatClock(position)} / {formatClock(total)}
            </span>
          </div>
          <div className="flex items-center gap-0 sm:gap-1">
            <Button
              aria-label={isPlaying ? "Pause" : state === "ended" ? "Play again" : "Play"}
              onClick={togglePlay}
              size="icon"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              variant="ghost"
            >
              {isPlaying ? <PauseIcon /> : state === "ended" ? <RotateCcwIcon /> : <PlayIcon />}
            </Button>
            <Button
              aria-label={`Back ${SKIP_SEC} seconds`}
              onClick={() => seekTo(position - SKIP_SEC)}
              size="icon"
              title={`Back ${SKIP_SEC} seconds (←)`}
              variant="ghost"
            >
              <SkipBackIcon />
            </Button>
            <Button
              aria-label={`Forward ${SKIP_SEC} seconds`}
              onClick={() => seekTo(position + SKIP_SEC)}
              size="icon"
              title={`Forward ${SKIP_SEC} seconds (→)`}
              variant="ghost"
            >
              <SkipForwardIcon />
            </Button>
            <span className="flex-1" />
            <Button
              aria-label={`Speed: ${speed} times`}
              className="font-mono"
              onClick={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
                if (videoRef.current) videoRef.current.playbackRate = next;
                setSpeed(next);
              }}
              title="Speed"
              variant="ghost"
            >
              {speed}×
            </Button>
            <Button
              aria-label={isMuted ? "Unmute" : "Mute"}
              onClick={() => setIsMuted(!isMuted)}
              size="icon"
              title={isMuted ? "Unmute (M)" : "Mute (M)"}
              variant="ghost"
            >
              {isMuted ? <VolumeXIcon /> : <Volume2Icon />}
            </Button>
            <Button
              aria-label="Full screen"
              onClick={() => toggleFullscreen(frameRef.current, videoRef.current)}
              size="icon"
              title="Full screen (F)"
              variant="ghost"
            >
              <MaximizeIcon />
            </Button>
          </div>
        </div>
      </div>
    </DeviceColumns>
  );
}

function RecordingList({
  currentIndex,
  onSelect,
  segments,
}: {
  currentIndex: number;
  onSelect: (index: number) => void;
  segments: Segment[];
}) {
  const listRef = useRef<HTMLUListElement>(null);

  // Playback moves through the recordings by itself, so the list keeps the current one in view.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>("[aria-current=true]");
    if (!list || !item) return;
    const { offsetHeight, offsetTop } = item;
    if (offsetTop < list.scrollTop) list.scrollTop = offsetTop;
    else if (offsetTop + offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = offsetTop + offsetHeight - list.clientHeight;
    }
  }, [currentIndex]);

  return (
    <section>
      <h2 className="flex items-baseline justify-between p-4 pb-3 font-heading text-sm font-medium">
        Recordings
        <span className="font-sans text-xs font-normal text-muted-foreground tabular-nums">{segments.length}</span>
      </h2>
      <ul className="relative max-h-56 divide-y overflow-y-auto border-t" ref={listRef}>
        {segments
          .map(({ duration, recording }, index) => {
            const alerts = recording.data.matchedAlerts ?? [];
            const alert = alerts.find(({ severity }) => severity === "error") ?? alerts[0];
            const isCurrent = index === currentIndex;
            return (
              <li key={recording.id}>
                <button
                  aria-current={isCurrent}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2 px-4 text-left text-xs outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11",
                    isCurrent && "bg-accent font-medium",
                  )}
                  onClick={() => onSelect(index)}
                  type="button"
                >
                  <span className="flex-1 tabular-nums">{formatMoment(recording.startedAt)}</span>
                  {alert ? <StatusIcon aria-label="Raised an alert" style={severityStyle(alert.severity)} /> : null}
                  <span className="text-muted-foreground">{formatDuration(duration)}</span>
                </button>
              </li>
            );
          })
          .reverse()}
      </ul>
    </section>
  );
}

/** What the analysis found in the recording that is playing. */
function RecordingDetails({
  frames,
  onSeek,
  segment,
}: {
  frames: VideoFrameRow[];
  onSeek: (offset: number) => void;
  segment: Segment;
}) {
  const { data, id } = segment.recording;
  const counts = Object.entries(data.detectionCounts ?? {})
    .filter(([label]) => !label.startsWith("__"))
    .sort(([, a], [, b]) => b - a);
  const sceneSummary = data.sceneResults?.find(({ summary }) => summary)?.summary;
  const recordingFrames = framesOf(id, frames);

  return (
    <>
      <SidebarSection title="Detected">
        {counts.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {data.analyzedAt ? "Nothing was detected in this recording." : "This recording has not been analyzed."}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-xs">
            {counts.map(([label, count]) => (
              <li className="flex items-baseline justify-between gap-4" key={label}>
                {formatLabel(label)}
                <span className="text-muted-foreground tabular-nums">{formatCount(count, "time")}</span>
              </li>
            ))}
          </ul>
        )}
        {recordingFrames.length > 0 ? (
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {recordingFrames.map((frame) => (
              <li key={frame.id}>
                <button
                  className="w-full border text-left outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onSeek(frame.atSec)}
                  type="button"
                >
                  <DetectionFrame alt="" className="aspect-video w-full bg-black" frame={frame} />
                  <span className="block truncate px-2 py-1 text-[11px] text-muted-foreground">
                    {formatClock(frame.atSec)}, {describeDetections(frame)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </SidebarSection>
      {sceneSummary ? (
        <SidebarSection title="Scene Summary">
          <p className="text-xs leading-relaxed">{sceneSummary}</p>
          <p className="mt-2 text-xs text-muted-foreground">Written by AI. Check it against the recording.</p>
        </SidebarSection>
      ) : null}
    </>
  );
}
