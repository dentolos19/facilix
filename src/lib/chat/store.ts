import { ChatClient, type UIMessage } from "@tanstack/ai-client";
import { fetchServerSentEvents } from "@tanstack/ai-react";
import { createStore } from "@tanstack/react-store";

import { ChatRefusedError, resolveChatError } from "#/lib/chat/errors";
import { localChatPersistence } from "#/lib/chat/persistence";

export interface FacilityChatState {
  messages: UIMessage[];
  isLoading: boolean;
  error: Error | undefined;
}

interface ChatEntry {
  client: ChatClient;
  state: FacilityChatState;
}

export const chatStore = createStore<{ clients: Map<string, ChatEntry> }>({ clients: new Map() });

/** Shows the server's own message for a refused request, such as a rate limit, instead of its status code. */
function makeFetchChat(onRefusal: (message: string | undefined) => void) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    onRefusal(undefined);
    const response = await fetch(input, init);
    if (response.ok) return response;
    const isText = response.headers.get("content-type")?.startsWith("text/plain");
    const message = (isText && (await response.text()).trim()) || "The assistant is unavailable. Please try again.";
    onRefusal(message);
    throw new ChatRefusedError(message);
  };
}

function makeClient(facilityId: string): ChatClient {
  let refusedMessage: string | undefined;
  const fetchChat = makeFetchChat((message) => {
    refusedMessage = message;
  });
  return new ChatClient({
    threadId: `facility-chat-${facilityId}`,
    connection: fetchServerSentEvents("/api/chat", { fetchClient: fetchChat as typeof fetch }),
    forwardedProps: { facilityId },
    persistence: localChatPersistence,
    onMessagesChange: (messages) => updateEntry(facilityId, { messages: [...messages] }),
    onLoadingChange: (isLoading) => updateEntry(facilityId, { isLoading }),
    onErrorChange: (error) => {
      if (!error) refusedMessage = undefined;
      updateEntry(facilityId, { error: resolveChatError(error, refusedMessage) });
    },
  });
}

function setEntry(facilityId: string, entry: ChatEntry) {
  chatStore.setState(({ clients }) => ({ clients: new Map(clients).set(facilityId, entry) }));
}

function updateEntry(facilityId: string, patch: Partial<FacilityChatState>) {
  const entry = chatStore.state.clients.get(facilityId);
  if (entry) setEntry(facilityId, { ...entry, state: { ...entry.state, ...patch } });
}

/** A facility's chat, which starts once and then lives as long as the page, so it survives navigation. */
export function getChatEntry(facilityId: string): ChatEntry {
  const existing = chatStore.state.clients.get(facilityId);
  if (existing) return existing;

  const client = makeClient(facilityId);
  // The saved messages come with the entry, so the store never shows an empty chat first.
  const entry: ChatEntry = { client, state: { messages: client.getMessages(), isLoading: false, error: undefined } };
  client.subscribe();
  setEntry(facilityId, entry);
  return entry;
}
