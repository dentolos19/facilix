import { type DetectionBox, EvidenceImage } from "#/components/evidence-image";
import { assetUrl } from "#/lib/assets";
import { getDetectionRect } from "#/lib/detections";
import type { VideoFrameRow } from "#/lib/functions/recordings";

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
      src={assetUrl(frame.assetId)}
      width={frame.image.width}
    />
  );
}
