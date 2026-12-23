import { ImageOffIcon, ImagesIcon, VideoIcon } from "lucide-react";
import { useState } from "react";

import { ChatCard, ChatCardEmpty } from "#/components/chat/chat-card";
import { StateMessage } from "#/components/state-message";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#/components/ui/dialog";
import type { UiMediaEntry, UiMediaGallery } from "#/lib/chat/ui";
import { formatDateTime, formatDuration, formatExact } from "#/lib/format";

const LIMIT = 12;

const SOURCE_LABEL: Record<UiMediaEntry["source"], string> = {
  detection: "Detection",
  event: "Event",
  recording: "Recording",
};

export function MediaGalleryCard({ data }: { data: UiMediaGallery }) {
  const [preview, setPreview] = useState<UiMediaEntry | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  if (data.entries.length === 0) {
    return <ChatCardEmpty icon={ImagesIcon}>No recordings or images match.</ChatCardEmpty>;
  }

  const entries = isExpanded ? data.entries : data.entries.slice(0, LIMIT);

  return (
    <>
      <ChatCard>
        <ul className="grid grid-cols-2 gap-px bg-border @md/chat:grid-cols-3 @xl/chat:grid-cols-4">
          {entries.map((entry, index) => (
            <li className="bg-card" key={`${entry.id}-${index}`}>
              <button
                className="block w-full text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => setPreview(entry)}
                type="button"
              >
                <span className="flex aspect-video items-center justify-center overflow-hidden bg-muted text-muted-foreground">
                  <Thumbnail entry={entry} />
                </span>
                <span className="block px-2 py-1.5 text-xs">
                  <span className="block font-medium">
                    {SOURCE_LABEL[entry.source]}
                    {entry.durationSec ? `, ${formatDuration(entry.durationSec)}` : null}
                  </span>
                  <time className="block text-muted-foreground" dateTime={entry.createdAt}>
                    {formatDateTime(entry.createdAt)}
                  </time>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {data.entries.length > LIMIT ? (
          <Button
            className="w-full border-t border-t-border"
            onClick={() => setIsExpanded(!isExpanded)}
            variant="ghost"
          >
            {isExpanded ? "Show Fewer" : `Show All ${data.entries.length}`}
          </Button>
        ) : null}
      </ChatCard>

      <Dialog onOpenChange={(open) => !open && setPreview(null)} open={preview !== null}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem-var(--concept-notice-height))] flex-col sm:max-w-[min(64rem,calc(100%-2rem))]">
          {preview ? (
            <>
              <DialogHeader>
                <DialogTitle>{SOURCE_LABEL[preview.source]}</DialogTitle>
                <DialogDescription>{formatExact(preview.createdAt)}</DialogDescription>
              </DialogHeader>
              <Media className="min-h-0 w-full flex-1 bg-muted object-contain" key={preview.id} media={preview} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Thumbnail({ entry }: { entry: UiMediaEntry }) {
  const [hasFailed, setHasFailed] = useState(false);
  if (entry.kind === "video") return <VideoIcon aria-hidden className="size-6" />;
  if (hasFailed) return <ImageOffIcon aria-hidden className="size-6" />;
  return (
    <img alt="" className="size-full object-cover" loading="lazy" onError={() => setHasFailed(true)} src={entry.url} />
  );
}

interface MediaProps {
  className: string;
  media: Pick<UiMediaEntry, "kind" | "name" | "url">;
}

/** A recording or image in full, or a message when its file no longer loads. */
export function Media({ className, media }: MediaProps) {
  const [hasFailed, setHasFailed] = useState(false);

  if (hasFailed) {
    return (
      <StateMessage
        className="min-h-48"
        description="It may have been deleted or be past the facility's retention period."
        icon={ImageOffIcon}
        title="Unable to Load the File"
      />
    );
  }

  return media.kind === "video" ? (
    <video
      aria-label={media.name}
      className={className}
      controls
      onError={() => setHasFailed(true)}
      playsInline
      preload="metadata"
      src={media.url}
    />
  ) : (
    <img alt={media.name} className={className} onError={() => setHasFailed(true)} src={media.url} />
  );
}
