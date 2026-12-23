import { type DetectionBox, EvidenceImage } from "#/components/evidence-image";
import type { VideoFrameRow } from "#/lib/functions/recordings";

import { getDetectionRect } from "./detection-frame-utils";

/** A saved frame with a box around everything that was detected in it. */
export function DetectionFrame({ alt, className, frame }: { alt: string; className?: string; frame: VideoFrameRow }) {
  const boxes = frame.detections.flatMap((detection): DetectionBox[] => {
    const rect = getDetectionRect(detection);
    return rect ? [{ confidence: detection.confidence, label: detection.label, ...rect }] : [];
  });
  return (
    <EvidenceImage
      alt={alt}
      className={className}
      detections={boxes}
      height={frame.image.height}
      src={`/assets/${encodeURIComponent(frame.assetId)}`}
      width={frame.image.width}
    />
  );
}
