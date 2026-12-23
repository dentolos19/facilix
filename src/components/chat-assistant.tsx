import { type UIMessage } from "@tanstack/ai-react";
import {
  ActivityIcon,
  CircleAlertIcon,
  DatabaseIcon,
  ExpandIcon,
  EyeIcon,
  ImagesIcon,
  LoaderCircleIcon,
  SearchIcon,
  SendIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Streamdown } from "streamdown";

import { ConfirmDialog } from "#/components/confirm-dialog";
import { severityStyle } from "#/components/status-indicator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "#/components/ui/accordion";
import { Bubble, BubbleContent } from "#/components/ui/bubble";
import { Button } from "#/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { Field, FieldError, FieldGroup } from "#/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "#/components/ui/input-group";
import { Marker, MarkerContent, MarkerIcon } from "#/components/ui/marker";
import { Message, MessageContent } from "#/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "#/components/ui/message-scroller";
import { useFacilityChat } from "#/hooks/use-chat";
import { chatErrorMessage } from "#/lib/chat/errors";
import type { UiPayload } from "#/lib/chat/ui";
import { cn } from "#/lib/utils";

import { DeviceListCard } from "./chat/device-list-card";
import { EventListCard } from "./chat/event-list-card";
import { FacilityMapCard } from "./chat/facility-map-card";
import { FacilitySummaryCard } from "./chat/facility-summary-card";
import { MediaGalleryCard } from "./chat/media-gallery-card";
import { MediaInspectionCard } from "./chat/media-inspection-card";
import { SensorHistoryCard } from "./chat/sensor-history-card";

type MessagePart = UIMessage["parts"][number];
type ToolCallPart = Extract<MessagePart, { type: "tool-call" }>;
type ThinkingPart = Extract<MessagePart, { type: "thinking" }>;

// Facility data can carry text that steers the model, and an image on another site would send that site whatever the
// model put in its address, so only the app's own media is shown.
const MARKDOWN_COMPONENTS = {
  img: ({ src, alt }: React.ComponentProps<"img">) =>
    typeof src === "string" && /^\/(assets|samples)\//.test(src) ? (
      <img alt={alt ?? ""} loading="lazy" src={src} />
    ) : null,
};

const SUGGESTED_QUESTIONS = [
  "Show me the map and its devices",
  "What needs my attention right now?",
  "Summarize the latest events",
  "Which sensors look unusual?",
];

const TOOL_PRESENTATION = {
  get_facility_overview: {
    activeLabel: "Reading facility overview",
    completeLabel: "Read facility overview",
    icon: DatabaseIcon,
  },
  search_facility_events: {
    activeLabel: "Searching facility events",
    completeLabel: "Searched facility events",
    icon: SearchIcon,
  },
  get_sensor_history: {
    activeLabel: "Reviewing sensor history",
    completeLabel: "Reviewed sensor history",
    icon: ActivityIcon,
  },
  list_facility_media: {
    activeLabel: "Finding facility media",
    completeLabel: "Found facility media",
    icon: ImagesIcon,
  },
  inspect_facility_media: {
    activeLabel: "Inspecting facility media",
    completeLabel: "Inspected facility media",
    icon: EyeIcon,
  },
} satisfies Record<
  string,
  {
    activeLabel: string;
    completeLabel: string;
    icon: React.ComponentType<React.ComponentProps<"svg">>;
  }
>;

function toolPresentation(name: string) {
  return (
    TOOL_PRESENTATION[name as keyof typeof TOOL_PRESENTATION] ?? {
      activeLabel: "Reviewing facility data",
      completeLabel: "Reviewed facility data",
      icon: SearchIcon,
    }
  );
}

function toolInput(part: ToolCallPart): Record<string, unknown> {
  if (part.input && typeof part.input === "object") return part.input as Record<string, unknown>;
  try {
    const parsed = JSON.parse(part.arguments) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toolDetail(part: ToolCallPart): string | null {
  const input = toolInput(part);
  if (part.name === "search_facility_events") {
    const query = typeof input.query === "string" ? input.query : null;
    const severity = typeof input.severity === "string" ? severityStyle(input.severity).label : null;
    return (
      [severity ? `${severity} events` : null, query ? `matching \u201c${query}\u201d` : null]
        .filter(Boolean)
        .join(" ") || null
    );
  }
  if (part.name === "inspect_facility_media") {
    return typeof input.question === "string" ? input.question : null;
  }
  return null;
}

function extractUiPayloads(part: ToolCallPart): UiPayload[] {
  if (part.state !== "complete") return [];
  const output = (part as Record<string, unknown>).output;
  if (!output || typeof output !== "object") return [];
  const ui = (output as Record<string, unknown>).ui;
  if (!Array.isArray(ui)) return [];
  return ui as UiPayload[];
}

function mergeAssistantMessages(messages: UIMessage[]): UIMessage[] {
  const grouped: UIMessage[] = [];
  for (const message of messages) {
    const previous = grouped.at(-1);
    if (message.role === "assistant" && previous?.role === "assistant") {
      grouped[grouped.length - 1] = {
        ...previous,
        id: `${previous.id}:${message.id}`,
        parts: [...previous.parts, ...message.parts],
      };
    } else {
      grouped.push(message);
    }
  }
  return grouped;
}

function ActivityDetails({
  messageId,
  thinkingParts,
  toolParts,
}: {
  messageId: string;
  thinkingParts: ThinkingPart[];
  toolParts: ToolCallPart[];
}) {
  return (
    <div className="ml-2 flex flex-col gap-4 border-l border-border pl-4">
      {thinkingParts.length > 0 ? (
        <div className="flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
          {thinkingParts.map((part, index) => (
            <div className="whitespace-pre-wrap" key={`${messageId}-thinking-${index}`}>
              <Streamdown components={MARKDOWN_COMPONENTS}>{part.content || "Thinking\u2026"}</Streamdown>
            </div>
          ))}
        </div>
      ) : null}
      {toolParts.length > 0 ? (
        <div className="flex flex-col gap-3">
          {toolParts.map((part) => {
            const presentation = toolPresentation(part.name);
            const Icon = presentation.icon;
            const complete = part.state === "complete";
            const failed = part.state === "error";
            const detail = toolDetail(part);
            return (
              <Marker className="items-start text-xs" key={part.id}>
                <MarkerIcon>
                  {failed ? (
                    <CircleAlertIcon className="text-destructive" />
                  ) : complete ? (
                    <Icon />
                  ) : (
                    <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
                  )}
                </MarkerIcon>
                <MarkerContent className="flex flex-col gap-0.5">
                  <span>{complete ? presentation.completeLabel : presentation.activeLabel}</span>
                  {detail ? <span className="line-clamp-2 text-muted-foreground">{detail}</span> : null}
                </MarkerContent>
              </Marker>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function AssistantActivity({
  messageId,
  thinkingParts,
  toolParts,
  isWorking,
}: {
  messageId: string;
  thinkingParts: ThinkingPart[];
  toolParts: ToolCallPart[];
  isWorking: boolean;
}) {
  if (thinkingParts.length === 0 && toolParts.length === 0) return null;

  const activeTool = toolParts
    .slice()
    .reverse()
    .find((part: ToolCallPart) => part.state !== "complete" && part.state !== "error");
  const failed = toolParts.some((part) => part.state === "error");
  const lastTool = toolParts.at(-1);
  const summary = activeTool
    ? toolPresentation(activeTool.name).activeLabel
    : failed
      ? "Some data was unavailable"
      : toolParts.length > 1
        ? "Reviewed facility data"
        : lastTool
          ? toolPresentation(lastTool.name).completeLabel
          : "Thought about your question";
  const active = Boolean(activeTool) || isWorking;

  if (active) {
    return (
      <div className="flex max-w-xl flex-col gap-3 py-1">
        <Marker>
          <MarkerIcon>
            <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
          </MarkerIcon>
          <MarkerContent>
            <span className="shimmer">{summary}</span>
          </MarkerContent>
        </Marker>
        <ActivityDetails messageId={messageId} thinkingParts={thinkingParts} toolParts={toolParts} />
      </div>
    );
  }

  return (
    <Accordion className="max-w-xl" collapsible type="single">
      <AccordionItem className="border-0" value="activity">
        <AccordionTrigger className="py-1 text-sm font-normal text-muted-foreground hover:no-underline">
          {summary}
        </AccordionTrigger>
        <AccordionContent className="pt-3 pb-1">
          <ActivityDetails messageId={messageId} thinkingParts={thinkingParts} toolParts={toolParts} />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function UiRenderer({ facilityId, payloads }: { facilityId: string; payloads: UiPayload[] }) {
  return (
    <>
      {payloads.map((payload, index) => {
        switch (payload.kind) {
          case "facility-summary":
            return <FacilitySummaryCard data={payload.data} key={`ui-${index}`} />;
          case "facility-map":
            return <FacilityMapCard data={payload.data} key={`ui-${index}`} />;
          case "device-list":
            return <DeviceListCard data={payload.data} key={`ui-${index}`} />;
          case "sensor-history":
            return <SensorHistoryCard data={payload.data} key={`ui-${index}`} />;
          case "event-list":
            return <EventListCard data={payload.data} facilityId={facilityId} key={`ui-${index}`} />;
          case "media-gallery":
            return <MediaGalleryCard data={payload.data} key={`ui-${index}`} />;
          case "media-inspection":
            return <MediaInspectionCard data={payload.data} key={`ui-${index}`} />;
          default:
            return null;
        }
      })}
    </>
  );
}

interface ChatMessageProps {
  facilityId: string;
  isLatest: boolean;
  isLoading: boolean;
  message: UIMessage;
}

function ChatMessage({ facilityId, isLatest, isLoading, message }: ChatMessageProps) {
  const isUser = message.role === "user";
  const textParts = message.parts.filter(
    (part): part is Extract<MessagePart, { type: "text" }> => part.type === "text",
  );
  const toolParts = message.parts.filter((part): part is ToolCallPart => part.type === "tool-call");
  const thinkingParts = message.parts.filter((part): part is ThinkingPart => part.type === "thinking");
  const completedToolParts = toolParts.filter((part) => part.state === "complete");
  const uiPayloads = useMemo(() => completedToolParts.flatMap(extractUiPayloads), [completedToolParts]);
  const hasVisibleContent =
    textParts.some((part) => part.content.trim()) || toolParts.length > 0 || thinkingParts.length > 0;

  if (!hasVisibleContent) return null;

  return (
    <Message align={isUser ? "end" : "start"} className="mx-auto max-w-3xl px-4">
      <MessageContent className={cn(isUser ? "max-w-[85%]" : "max-w-full", "gap-3")}>
        {!isUser ? (
          <AssistantActivity
            isWorking={isLatest && isLoading && !textParts.some((part) => part.content.trim())}
            messageId={message.id}
            thinkingParts={thinkingParts}
            toolParts={toolParts}
          />
        ) : null}
        {textParts.map((part, index) => {
          if (!part.content.trim()) return null;
          if (isUser) {
            return (
              <Bubble align="end" key={`${message.id}-text-${index}`} variant="secondary">
                <BubbleContent className="whitespace-pre-wrap">{part.content}</BubbleContent>
              </Bubble>
            );
          }
          return (
            <Bubble key={`${message.id}-text-${index}`} variant="ghost">
              <BubbleContent className="prose prose-sm max-w-none text-[0.9375rem] leading-7 prose-neutral dark:prose-invert">
                <Streamdown components={MARKDOWN_COMPONENTS}>{part.content}</Streamdown>
              </BubbleContent>
            </Bubble>
          );
        })}
        {!isUser && uiPayloads.length > 0 ? <UiRenderer facilityId={facilityId} payloads={uiPayloads} /> : null}
      </MessageContent>
    </Message>
  );
}

export function ChatAssistant({
  facilityId,
  className,
  onClose,
  onExpand,
  hideHeader,
}: {
  facilityId: string;
  className?: string;
  onClose?: () => void;
  onExpand?: () => void;
  hideHeader?: boolean;
}) {
  const [input, setInput] = useState("");
  const [isClearing, setIsClearing] = useState(false);
  const { messages, sendMessage, isLoading, error, stop, clear } = useFacilityChat(facilityId);
  const groupedMessages = useMemo(() => mergeAssistantMessages(messages), [messages]);

  async function submit(question: string) {
    const value = question.trim();
    if (!value || isLoading) return;
    setInput("");
    await sendMessage(value);
  }

  return (
    <section
      aria-label="Chat assistant"
      className={cn("@container/chat flex min-h-0 flex-1 flex-col overflow-hidden bg-background", className)}
    >
      {!hideHeader ? (
        <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border pr-2 pl-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-medium">Assistant</h2>
          </div>
          {groupedMessages.length > 0 ? (
            <Button aria-label="Clear Chat" onClick={() => setIsClearing(true)} size="icon" variant="ghost">
              <Trash2Icon />
            </Button>
          ) : null}
          {onExpand ? (
            <Button aria-label="Expand Chat" onClick={onExpand} size="icon" variant="ghost">
              <ExpandIcon />
            </Button>
          ) : null}
          {onClose ? (
            <Button aria-label="Close Chat" onClick={onClose} size="icon" variant="ghost">
              <XIcon />
            </Button>
          ) : null}
        </header>
      ) : null}

      <div className="min-h-0 flex-1">
        {groupedMessages.length === 0 ? (
          <Empty className="mx-auto h-full max-w-3xl px-6">
            <EmptyHeader>
              <EmptyTitle className="text-xl">What would you like to know?</EmptyTitle>
              <EmptyDescription>
                Ask about this facility's devices, events, readings, or recordings. Answers can be wrong, so check what
                matters.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="max-w-xl">
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((question) => (
                  <Button
                    className="h-auto min-h-9 px-3 py-2 text-left whitespace-normal"
                    key={question}
                    onClick={() => void submit(question)}
                    variant="outline"
                  >
                    {question}
                  </Button>
                ))}
              </div>
            </EmptyContent>
          </Empty>
        ) : (
          <MessageScrollerProvider autoScroll>
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="gap-8 py-6">
                  {groupedMessages.map((message, index) => (
                    <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={message.role === "user"}>
                      <ChatMessage
                        facilityId={facilityId}
                        isLatest={index === groupedMessages.length - 1}
                        isLoading={isLoading}
                        message={message}
                      />
                    </MessageScrollerItem>
                  ))}
                  {isLoading && groupedMessages.at(-1)?.role === "user" ? (
                    <MessageScrollerItem messageId="chat-thinking">
                      <Message className="mx-auto max-w-3xl px-4" align="start">
                        <MessageContent>
                          <Marker>
                            <MarkerIcon>
                              <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
                            </MarkerIcon>
                            <MarkerContent>
                              <span className="shimmer">Thinking</span>
                            </MarkerContent>
                          </Marker>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  ) : null}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        )}
      </div>

      <form
        className="shrink-0 px-3 pt-2 pb-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(input);
        }}
      >
        <div className="mx-auto max-w-3xl">
          <FieldGroup className="gap-1.5">
            <Field>
              <InputGroup>
                <InputGroupTextarea
                  aria-label="Ask about this facility"
                  autoComplete="off"
                  className="max-h-32 min-h-12 px-3 pt-3"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Ask about this facility"
                  rows={1}
                  value={input}
                />
                <InputGroupAddon align="block-end">
                  <span className="text-[11px] font-normal">Powered by Qwen</span>
                  <div className="ml-auto flex items-center gap-1">
                    {hideHeader && groupedMessages.length > 0 ? (
                      <InputGroupButton
                        aria-label="Clear Chat"
                        onClick={() => setIsClearing(true)}
                        size="icon-sm"
                        variant="ghost"
                      >
                        <Trash2Icon />
                      </InputGroupButton>
                    ) : null}
                    {isLoading ? (
                      <InputGroupButton aria-label="Stop Answer" onClick={stop} size="icon-sm" variant="outline">
                        <SquareIcon />
                      </InputGroupButton>
                    ) : (
                      <InputGroupButton
                        aria-label="Send"
                        disabled={!input.trim()}
                        size="icon-sm"
                        type="submit"
                        variant="default"
                      >
                        <SendIcon />
                      </InputGroupButton>
                    )}
                  </div>
                </InputGroupAddon>
              </InputGroup>
            </Field>
            <FieldError>{error ? chatErrorMessage(error) : null}</FieldError>
          </FieldGroup>
        </div>
      </form>

      <ConfirmDialog
        confirmLabel="Clear Chat"
        description="This deletes the conversation from this browser."
        onConfirm={async () => clear()}
        onOpenChange={setIsClearing}
        open={isClearing}
        pendingLabel="Clearing…"
        title="Clear Chat?"
      />
    </section>
  );
}
