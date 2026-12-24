import type { ObjectDetectorResult } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";

import { formatCount } from "#/lib/format";

const MIN_INFERENCE_INTERVAL_MS = 125;

/** One color per kind of object, by its category index. */
const BOX_COLORS = [
  "#FF6B6B",
  "#4ECDC4",
  "#45B7D1",
  "#96CEB4",
  "#FFEAA7",
  "#DDA0DD",
  "#98D8C8",
  "#F7DC6F",
  "#BB8FCE",
  "#85C1E9",
  "#F0B27A",
  "#82E0AA",
];

/** Marks the objects in a playing video, about eight times a second. Everything runs in the browser. */
export function ObjectDetectionOverlay({ videoRef }: { videoRef: React.RefObject<HTMLVideoElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [detectionCount, setDetectionCount] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let detector: Awaited<ReturnType<typeof createDetector>> | undefined;
    let isActive = true;
    let frameRequest = 0;
    let lastInference = 0;

    async function start() {
      try {
        detector = await createDetector();
      } catch {
        if (isActive) setStatus("error");
        return;
      }
      if (!isActive) {
        detector.close();
        return;
      }
      setStatus("ready");
      frameRequest = requestAnimationFrame(onFrame);
    }

    function onFrame(now: DOMHighResTimeStamp) {
      if (!isActive) return;
      const video = videoRef.current;
      if (
        video &&
        detector &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        now - lastInference >= MIN_INFERENCE_INTERVAL_MS
      ) {
        lastInference = now;
        try {
          const result = detector.detectForVideo(video, performance.now());
          setDetectionCount(result.detections.length);
          drawDetections(video, result, canvasRef.current);
        } catch {
          // Reading pixels from cross-origin video fails unless the source sends CORS headers. Simulated feeds are
          // same-origin; external sources must.
          isActive = false;
          setStatus("error");
          return;
        }
      }
      if (video && "requestVideoFrameCallback" in video) video.requestVideoFrameCallback(onFrame);
      else frameRequest = requestAnimationFrame(onFrame);
    }

    void start();
    return () => {
      isActive = false;
      cancelAnimationFrame(frameRequest);
      detector?.close();
    };
  }, [videoRef]);

  return (
    <>
      {status === "error" ? null : (
        <canvas className="pointer-events-none absolute inset-0 z-10 size-full" ref={canvasRef} />
      )}
      <span
        className="pointer-events-none absolute top-2 right-2 z-20 bg-black/70 px-1.5 py-1 text-[11px] leading-none font-medium text-white"
        role="status"
      >
        {status === "loading"
          ? "Loading detection…"
          : status === "error"
            ? "Detection is unavailable for this video"
            : formatCount(detectionCount, "object")}
      </span>
    </>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createDetector() {
  const { FilesetResolver, ObjectDetector } = await import("@mediapipe/tasks-vision");

  const vision = await FilesetResolver.forVisionTasks(
    // Keep the loader version aligned with the installed MediaPipe package.
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm",
  );

  return ObjectDetector.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-tasks/object_detector/efficientdet_lite0_uint8.tflite",
      delegate: "CPU",
    },
    scoreThreshold: 0.5,
    maxResults: 8,
    runningMode: "VIDEO",
  });
}

function drawDetections(video: HTMLVideoElement, result: ObjectDetectorResult, canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw === 0 || vh === 0) return;

  // Fit the canvas drawing buffer to the element's displayed size
  const rect = canvas.getBoundingClientRect();
  const cw = rect.width;
  const ch = rect.height;
  if (cw === 0 || ch === 0) return;
  let bufferW = cw * (window.devicePixelRatio || 1);
  let bufferH = ch * (window.devicePixelRatio || 1);

  // Clamp to reasonable limits to avoid memory issues
  bufferW = Math.min(bufferW, 1920);
  bufferH = Math.min(bufferH, 1080);

  if (canvas.width !== bufferW || canvas.height !== bufferH) {
    canvas.width = bufferW;
    canvas.height = bufferH;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Compute the displayed video region (accounting for object-fit: contain)
  const videoAspect = vw / vh;
  const containerAspect = cw / ch;

  let displayW: number;
  let displayH: number;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > containerAspect) {
    // Video wider than container → letterbox top/bottom
    displayW = cw;
    displayH = cw / videoAspect;
    offsetY = (ch - displayH) / 2;
  } else {
    // Video taller than container → pillarbox left/right
    displayH = ch;
    displayW = ch * videoAspect;
    offsetX = (cw - displayW) / 2;
  }

  const scaleX = (bufferW / cw) * (displayW / vw);
  const scaleY = (bufferH / ch) * (displayH / vh);
  const originX = offsetX * (bufferW / cw);
  const originY = offsetY * (bufferH / ch);

  for (const detection of result.detections) {
    const box = detection.boundingBox;
    if (!box) continue;

    const topCat = detection.categories[0];
    if (!topCat) continue;

    const x = originX + box.originX * scaleX;
    const y = originY + box.originY * scaleY;
    const w = box.width * scaleX;
    const h = box.height * scaleY;

    const color = BOX_COLORS[topCat.index % BOX_COLORS.length];

    // Draw bounding box
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, Math.round(bufferW / 400));
    ctx.strokeRect(x, y, w, h);

    // Draw label background
    const label = `${topCat.categoryName} ${(topCat.score * 100).toFixed(0)}%`;
    ctx.font = `${Math.max(10, Math.round(bufferW / 50))}px ui-monospace, monospace`;
    const textMetrics = ctx.measureText(label);
    const labelHeight = 18;
    const labelPadding = 4;

    ctx.fillStyle = color;
    ctx.fillRect(x, y - labelHeight, textMetrics.width + labelPadding * 2, labelHeight);

    // Draw label text
    ctx.fillStyle = "#000";
    ctx.fillText(label, x + labelPadding, y - 4);
  }
}
