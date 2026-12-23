import { ExternalLinkIcon } from "lucide-react";

import { ChatCard } from "#/components/chat/chat-card";
import { Media } from "#/components/chat/media-gallery-card";
import { Button } from "#/components/ui/button";
import type { UiMediaInspection } from "#/lib/chat/ui";

export function MediaInspectionCard({ data }: { data: UiMediaInspection }) {
  const kind = data.assetType.startsWith("video/") ? "video" : data.assetType.startsWith("image/") ? "image" : null;

  return (
    <ChatCard>
      <div className="flex items-center justify-between border-b py-1 pr-1 pl-4">
        <h3 className="text-sm font-medium">Inspected {kind === "video" ? "Recording" : "Image"}</h3>
        <Button asChild size="icon" variant="ghost">
          <a aria-label="Open the File in a New Tab" href={data.assetUrl} rel="noopener noreferrer" target="_blank">
            <ExternalLinkIcon />
          </a>
        </Button>
      </div>
      {kind ? (
        <Media
          className="aspect-video w-full border-b bg-muted object-contain"
          media={{ kind, name: data.assetName, url: data.assetUrl }}
        />
      ) : null}
      <p className="px-4 py-3 text-sm leading-relaxed">{data.answer}</p>
    </ChatCard>
  );
}
