import { ChatClient, type ConnectionStatus, type UIMessage } from "@tanstack/ai-client";
import { fetchServerSentEvents } from "@tanstack/ai-react";
import { createStore } from "@tanstack/react-store";

import { ChatRefusedError, resolveChatError } from "#/lib/chat/errors";
import { localChatPersistence } from "#/lib/chat/persistence";

export interface FacilityChatState {
  messages: Array<UIMessage>;
  isLoading: boolean;
  error: Error | undefined;
  status: "ready" | "submitted" | "streaming" | "error";
  isSubscribed: boolean;
  connectionStatus: ConnectionStatus;
  sessionGenerating: boolean;
}

interface ChatEntry {
  client: ChatClient;
  state: FacilityChatState;
}

function createInitialState(): FacilityChatState {
  return {
    messages: [],
    isLoading: false,
    error: undefined,
    status: "ready",
    isSubscribed: false,
    connectionStatus: "disconnected",
    sessionGenerating: false,
  };
}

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
    onStatusChange: (status) => updateEntry(facilityId, { status }),
    onSubscriptionChange: (isSubscribed) => updateEntry(facilityId, { isSubscribed }),
    onConnectionStatusChange: (connectionStatus) => updateEntry(facilityId, { connectionStatus }),
    onSessionGeneratingChange: (sessionGenerating) => updateEntry(facilityId, { sessionGenerating }),
  });
}

function updateEntry(facilityId: string, patch: Partial<FacilityChatState>) {
  chatStore.setState((state) => {
    const entry = state.clients.get(facilityId);
    if (!entry) return state;
    const next: ChatEntry = { ...entry, state: { ...entry.state, ...patch } };
    const clients = new Map(state.clients);
    clients.set(facilityId, next);
    return { clients };
  });
}

function ensureEntry(facilityId: string): ChatEntry {
  const existing = chatStore.state.clients.get(facilityId);
  if (existing) return existing;

  const client = makeClient(facilityId);

  // Load persisted messages before the entry is visible so the store
  // never publishes an empty state when history exists.
  const messages = client.getMessages();
  const state: FacilityChatState = { ...createInitialState(), messages };
  const entry: ChatEntry = { client, state };

  // Start the background subscription so the session survives navigation.
  client.subscribe();

  chatStore.setState((previous) => {
    const clients = new Map(previous.clients);
    clients.set(facilityId, entry);
    return { clients };
  });

  return entry;
}

interface ChatStoreState {
  clients: Map<string, ChatEntry>;
}

export const chatStore = createStore<ChatStoreState>({
  clients: new Map(),
});

export function getChatEntry(facilityId: string): ChatEntry {
  return ensureEntry(facilityId);
}

export function getChatClient(facilityId: string): ChatClient {
  return getChatEntry(facilityId).client;
}
