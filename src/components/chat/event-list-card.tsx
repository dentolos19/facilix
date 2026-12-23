import { InboxIcon } from "lucide-react";

import { AlertItem } from "#/components/alert-item";
import { ChatCardEmpty, ChatCardList } from "#/components/chat/chat-card";
import type { UiEventList } from "#/lib/chat/ui";

const LIMIT = 6;

export function EventListCard({ data, facilityId }: { data: UiEventList; facilityId: string }) {
  if (data.events.length === 0) return <ChatCardEmpty icon={InboxIcon}>No events match.</ChatCardEmpty>;

  return (
    <ChatCardList
      items={data.events}
      limit={LIMIT}
      renderItem={(event) => <AlertItem alert={event} facilityId={facilityId} />}
    />
  );
}
