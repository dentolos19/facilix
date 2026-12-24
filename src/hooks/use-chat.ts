import { useSelector } from "@tanstack/react-store";

import { chatStore, getChatEntry } from "#/lib/chat/store";

export function useFacilityChat(facilityId: string) {
  const { client, state: initialState } = getChatEntry(facilityId);
  const state = useSelector(chatStore, (store) => store.clients.get(facilityId)?.state ?? initialState);

  return {
    ...state,
    sendMessage: (content: string) => client.sendMessage(content),
    stop: () => client.stop(),
    clear: () => client.clear(),
  };
}
