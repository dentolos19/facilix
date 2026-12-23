import { Maximize2Icon, MaximizeIcon, PauseIcon, PlayIcon, VideoOffIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "#/components/ui/dialog";
import { Spinner } from "#/components/ui/spinner";
import { cn } from "#/lib/utils";

import { ObjectDetectionOverlay } from "./object-detection-overlay";

interface CctvPlayerProps {
  className?: string;
  /** Marks objects in the picture as it plays, in the browser alone. */
  isDetecting?: boolean;
  /** The camera's name, for screen readers and the large view. */
  name: string;
  /** Loop period in seconds; defaults to the video's duration. */
  periodSec?: number;
  /** Looping MP4 of the feed. Without one, the camera is not set up. */
  src?: string | null;
  /** "compact" opens a large view with controls. "full" has the controls in place. */
  variant?: "compact" | "full";
}

/** A camera's live picture. */
export function CctvPlayer({ className, name, variant = "compact", ...feed }: CctvPlayerProps) {
  const [isEnlarged, setIsEnlarged] = useState(false);

  if (!feed.src) {
    return (
      <div
        className={cn(
          "flex aspect-video w-full flex-col items-center justify-center gap-2 border bg-muted/40 p-4 text-center text-xs text-muted-foreground",
          className,
        )}
      >
        <VideoOffIcon aria-hidden className="size-5" />
        No video feed is set up for this camera.
      </div>
    );
  }

  if (variant === "full") return <LivePlayer {...feed} className={className} hasControls name={name} src={feed.src} />;

  return (
    <>
      <div className={cn("relative aspect-video w-full", className)}>
        <LivePlayer {...feed} className="size-full" name={name} src={feed.src} />
        <button
          aria-label={`Enlarge the live feed of ${name}`}
          className="absolute inset-0 flex items-start justify-end p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          onClick={() => setIsEnlarged(true)}
          type="button"
        >
          <span className="flex size-7 items-center justify-center bg-black/70 text-white">
            <Maximize2Icon aria-hidden className="size-4" />
          </span>
        </button>
      </div>
      <Dialog onOpenChange={setIsEnlarged} open={isEnlarged}>
        <DialogContent className="gap-3 sm:max-w-[min(72rem,calc(100vw-4rem))]">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          <LivePlayer
            {...feed}
            className="aspect-video max-h-[calc(100dvh-10rem)]"
            hasControls
            name={name}
            src={feed.src}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

type PlayerState = "loading" | "playing" | "error" | "idle";

// ─── Live player hook ───────────────────────────────────────────────────────

/** How far playback may drift from the wall clock before it is re-synced. */
const DRIFT_TOLERANCE_SEC = 1.5;
const SYNC_INTERVAL_MS = 5000;

/** Position in a loop of `periodSec` that is live now. */
function liveOffsetSec(periodSec: number): number {
  return (Date.now() / 1000) % periodSec;
}

/**
 * Plays a looping MP4 as a live feed by mapping the wall clock onto the loop,
 * so every viewer sees the same moment as the recorder.
 */
function useLivePlayer(
  videoRef: RefObject<HTMLVideoElement | null>,
  src: string | null | undefined,
  periodSec: number | undefined,
): PlayerState {
  const [state, setState] = useState<PlayerState>("idle");

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) {
      return;
    }

    setState("loading");
    video.loop = true;
    video.src = src;

    const period = () => periodSec ?? (Number.isFinite(video.duration) ? video.duration : 0);

    const sync = () => {
      const p = period();
      if (!p || video.paused || video.seeking) return;
      const target = liveOffsetSec(p);
      const distance = Math.abs(video.currentTime - target);
      if (Math.min(distance, p - distance) > DRIFT_TOLERANCE_SEC) video.currentTime = target;
    };

    const onLoaded = () => {
      const p = period();
      if (p) video.currentTime = liveOffsetSec(p);
      video
        .play()
        .catch(() => {
          // Autoplay may be blocked; the feed is still available.
        })
        .finally(() => {
          setState("playing");
        });
    };

    const onError = () => {
      setState("error");
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") sync();
    };

    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("play", sync);
    video.addEventListener("error", onError);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(sync, SYNC_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("play", sync);
      video.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      video.removeAttribute("src");
      video.load();
      setState("idle");
    };
  }, [src, periodSec, videoRef]);

  return state;
}

// ─── Player ─────────────────────────────────────────────────────────────────

function LivePlayer({
  className,
  hasControls,
  isDetecting = false,
  name,
  periodSec,
  src,
}: {
  className?: string;
  hasControls?: boolean;
  isDetecting?: boolean;
  name: string;
  periodSec?: number;
  src: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const state = useLivePlayer(videoRef, src, periodSec);
  const isPlaying = useIsPlaying(videoRef);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  return (
    <div className={cn("relative w-full overflow-hidden bg-black", className)} ref={frameRef}>
      <video
        aria-label={`Live feed of ${name}`}
        className="size-full object-contain"
        crossOrigin="anonymous"
        muted
        playsInline
        ref={videoRef}
      />
      <ObjectDetectionOverlay enabled={isDetecting} videoRef={videoRef} />

      {state === "loading" || state === "error" ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted text-xs text-muted-foreground"
          role="status"
        >
          {state === "loading" ? <Spinner /> : <VideoOffIcon aria-hidden className="size-5" />}
          {state === "loading" ? "Connecting…" : "The live feed is unavailable."}
        </div>
      ) : null}

      {state === "playing" ? (
        <span className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 bg-black/70 px-1.5 py-1 text-[11px] leading-none font-medium text-white">
          {isPlaying ? (
            <span className="size-1.5 rounded-full bg-red-500" />
          ) : (
            <PauseIcon aria-hidden className="size-2.5 fill-current" />
          )}
          {isPlaying ? "Live" : "Paused"}
        </span>
      ) : null}

      {hasControls && state === "playing" ? (
        <>
          {isPlaying ? null : (
            <button
              aria-label="Play"
              className="absolute inset-0 flex items-center justify-center outline-none"
              onClick={togglePlay}
              tabIndex={-1}
              type="button"
            >
              <span className="flex size-14 items-center justify-center bg-black/70 text-white">
                <PlayIcon className="size-7 fill-white" />
              </span>
            </button>
          )}
          <PlaybackControls frameRef={frameRef} isPlaying={isPlaying} onTogglePlay={togglePlay} videoRef={videoRef} />
        </>
      ) : null}
    </div>
  );
}

function useIsPlaying(videoRef: RefObject<HTMLVideoElement | null>): boolean {
  const [isPlaying, setIsPlaying] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => setIsPlaying(!video.paused);
    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    sync();
    return () => {
      video.removeEventListener("play", sync);
      video.removeEventListener("pause", sync);
    };
  }, [videoRef]);
  return isPlaying;
}

/** Shows a player in full screen, or returns from it. */
export function toggleFullscreen(player: HTMLElement | null, video: HTMLVideoElement | null) {
  if (document.fullscreenElement) void document.exitFullscreen();
  else if (player?.requestFullscreen) void player.requestFullscreen().catch(() => {});
  // iPhones can only show the video itself in full screen.
  else (video as { webkitEnterFullscreen?: () => void } | null)?.webkitEnterFullscreen?.();
}

function PlaybackControls({
  frameRef,
  isPlaying,
  onTogglePlay,
  videoRef,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  isPlaying: boolean;
  onTogglePlay: () => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const [volume, setVolume] = useState(0);
  const lastVolumeRef = useRef(1);
  const changeVolume = (value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
    if (value > 0) lastVolumeRef.current = value;
    setVolume(value);
  };

  return (
    <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/70 px-1 text-white">
      <ControlButton
        icon={isPlaying ? PauseIcon : PlayIcon}
        label={isPlaying ? "Pause" : "Play"}
        onClick={onTogglePlay}
      />
      <ControlButton
        icon={volume === 0 ? VolumeXIcon : Volume2Icon}
        label={volume === 0 ? "Unmute" : "Mute"}
        onClick={() => changeVolume(volume === 0 ? lastVolumeRef.current : 0)}
      />
      <input
        aria-label="Volume"
        className="h-9 w-20 cursor-pointer accent-white outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset pointer-coarse:hidden"
        max={1}
        min={0}
        onChange={(event) => changeVolume(event.target.valueAsNumber)}
        step={0.05}
        type="range"
        value={volume}
      />
      <span className="flex-1" />
      <ControlButton
        icon={MaximizeIcon}
        label="Full screen"
        onClick={() => toggleFullscreen(frameRef.current, videoRef.current)}
      />
    </div>
  );
}

function ControlButton({ icon: Icon, label, onClick }: { icon: typeof PlayIcon; label: string; onClick: () => void }) {
  return (
    <Button
      aria-label={label}
      className="text-white hover:bg-white/20 hover:text-white focus-visible:ring-white dark:hover:bg-white/20"
      onClick={onClick}
      size="icon-lg"
      variant="ghost"
    >
      <Icon />
    </Button>
  );
}
