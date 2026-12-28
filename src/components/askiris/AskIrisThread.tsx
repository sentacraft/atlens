"use client";

import {
  getToolName,
  isToolUIPart,
  type DynamicToolUIPart,
  type ToolUIPart,
} from "ai";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import Markdown from "@/components/askiris/Markdown";
import ReplyActionBar from "@/components/askiris/ReplyActionBar";
import { CitationsProvider, SourceList } from "@/components/askiris/ReviewSources";
import RecommendationDeck, { type DeckItem } from "@/components/askiris/RecommendationDeck";
import LensTable from "@/components/askiris/LensTable";
import LensImageBlock from "@/components/askiris/LensImageBlock";
import type { LensDetailDisplayImage } from "@/lib/ai/lens-detail-images";
import ResponseFeedback from "@/components/askiris/ResponseFeedback";
import { useIrisTurnsSupport } from "@/components/askiris/IrisTurnsSupport";
import FeedbackCard from "@/components/feedback/FeedbackCard";
import type { FeedbackDraft } from "@/lib/feedback/feedback-draft";
import ChoiceCard from "@/components/askiris/ChoiceCard";
import GearRequestCard from "@/components/askiris/GearRequestCard";
import { SignInGate } from "@/components/askiris/SignInCard";
import { signInGate } from "@/lib/ai/sign-in-gate";
import { ASK_CHOICES, type ChoiceRequestInput, type ChoiceRequestOutput } from "@/lib/ai/choice-request";
import { ASK_FOR_GEAR, type GearRequestInput, type GearRequestOutput } from "@/lib/ai/gear-request";
import { completedPicks, LEAD_TOOLS, leadOf, streamingSafeMarkdown } from "@/lib/ai/presentation-lead";
import type { LensLinkIndex } from "@/lib/ai/lens-ref";
import type { LensSummary } from "@/lib/lens/data";
import type { LensTableColumn, Recommendation, ResolvedLens } from "@/lib/ai/recall";
import type { AskIrisUIMessage } from "@/lib/askiris/message-metadata";
import { isAwaitingUserToolPart } from "@/lib/askiris/tool-parts";
import { usedCatalog } from "@/lib/askiris/catalog-source";
import {
  canResolveReplyAction,
  dedupeReplyActions,
  extractReplyActions,
  type ReplyAction,
} from "@/lib/askiris/reply-actions";
import { useChatLinkTargets } from "@/components/askiris/ChatLinkContext";
import type { TurnStatus } from "@/components/askiris/useConversation";
import { messageCitations } from "@/lib/askiris/review-citations";

function traceSummary(output: unknown): string {
  if (output && typeof output === "object") {
    const o = output as Record<string, unknown>;
    if (Array.isArray(o.matches) && Array.isArray(o.maybe)) {
      return `${o.totalMatched ?? "?"} matched · ${o.matches.length} shown · ${o.maybe.length} maybe`;
    }
    if (Array.isArray(o.results)) {
      return `${o.results.length} results`;
    }
    if (Array.isArray(o.lenses)) {
      return `${o.lenses.length} tabled`;
    }
  }
  return "—";
}

function ToolTrace({ part }: { part: ToolUIPart | DynamicToolUIPart }) {
  return (
    <div className="text-muted-foreground border-muted mt-2 rounded border border-dashed px-2 py-1 font-mono text-xs">
      <div className="font-semibold">
        🔧 {getToolName(part)} · {part.state}
      </div>
      {"input" in part && part.input != null ? (
        <pre className="mt-1 break-all whitespace-pre-wrap">in: {JSON.stringify(part.input)}</pre>
      ) : null}
      {part.state === "output-available" ? (
        <details className="mt-1">
          <summary className="cursor-pointer">out: {traceSummary(part.output)}</summary>
          <pre className="mt-1 break-all whitespace-pre-wrap">{JSON.stringify(part.output, null, 2)}</pre>
        </details>
      ) : null}
      {part.state === "output-error" ? (
        <pre className="text-destructive mt-1 break-all whitespace-pre-wrap">error: {part.errorText}</pre>
      ) : null}
    </div>
  );
}

/** What the thread needs to show the cards a turn pauses on and hand the user's answers back to the chat. */
export interface ChatCardBinding {
  lenses: LensSummary[];
  answerGear: (toolCallId: string, output: GearRequestOutput) => void;
  answerChoices: (toolCallId: string, output: ChoiceRequestOutput) => void;
  answerApproval: (approvalId: string, approved: boolean) => void;
  /** Where a sign-in that leaves the page returns, reopening this conversation. */
  signInReturnTo: () => string;
}

interface ToolPartProps {
  part: ToolUIPart | DynamicToolUIPart;
  debug: boolean;
  cards?: ChatCardBinding;
  /** The part belongs to the newest settled reply and may still accept user input. */
  interactive: boolean;
  /** The part belongs to the reply now streaming. */
  streaming: boolean;
  onExpand?: () => void;
}

function pendingDeckItems(input: unknown, lenses: LensLinkIndex | undefined): DeckItem[] {
  return completedPicks(input).flatMap(({ ref, reason }) => {
    const lens = lenses?.[ref];
    return lens
      ? [{ id: lens.id, mount: lens.mount, name: lens.name, reason: streamingSafeMarkdown(reason), pending: true }]
      : [];
  });
}

/** A call to one of LEAD_TOOLS: its intro shows as it streams, above what the tool presents. */
function LeadToolPart({ part, debug, cards, interactive, streaming, onExpand }: ToolPartProps) {
  const targets = useChatLinkTargets();
  // Fixed at mount, so the cards of a stored reply never animate in.
  const [animate] = useState(streaming);
  // The model retries a failed call with a new intro, so none of the failed one stays on screen.
  if (part.state === "output-error") {
    return debug ? <ToolTrace part={part} /> : null;
  }
  const name = getToolName(part);
  // An aborted turn stores unfinished tool calls that ignoreIncompleteToolCalls drops next turn;
  // only askChoices legitimately pauses at input-available while waiting for the user.
  if (!streaming && part.state !== "output-available" && !(name === ASK_CHOICES && part.state === "input-available")) {
    return debug ? <ToolTrace part={part} /> : null;
  }
  const lead = leadOf(part);
  const prose = lead && (streaming || part.state === "input-streaming") ? streamingSafeMarkdown(lead) : lead;

  // Every state returns this same shape, so React updates the cards in place as the call completes.
  let body: ReactNode = null;
  switch (name) {
    case "recommendLenses": {
      const items =
        part.state === "output-available"
          ? (part.output as { recommendations: Recommendation[] }).recommendations
          : part.state === "input-streaming" || part.state === "input-available"
            ? pendingDeckItems(part.input, targets?.lenses)
            : [];
      if (items.length > 0) {
        body = (
          <div className="mb-4 w-full">
            <RecommendationDeck items={items} animate={animate} />
          </div>
        );
      }
      break;
    }
    case "showLensImages": {
      if (part.state === "output-available") {
        const { displayImages } = part.output as { displayImages?: LensDetailDisplayImage[] };
        if (displayImages?.length) {body = <LensImageBlock images={displayImages} />;}
      }
      break;
    }
    case "listLenses": {
      if (part.state === "output-available") {
        const { lenses, columns } = part.output as {
          lenses: (ResolvedLens & { owned?: boolean })[];
          columns: LensTableColumn[];
        };
        body = (
          <div className="mb-4 w-full">
            <LensTable lenses={lenses} columns={columns} onExpand={onExpand} />
          </div>
        );
      }
      break;
    }
    case ASK_CHOICES: {
      if (cards && (part.state === "input-available" || part.state === "output-available")) {
        body = (
          <div className="w-full px-1">
            <ChoiceCard
              input={(part.input ?? { questions: [] }) as ChoiceRequestInput}
              output={part.state === "output-available" ? (part.output as ChoiceRequestOutput) : undefined}
              active={interactive}
              onAnswer={(output) => cards.answerChoices(part.toolCallId, output)}
            />
          </div>
        );
      }
      break;
    }
  }

  return (
    <>
      {prose ? (
        <div className="text-foreground w-full px-1 text-sm">
          <Markdown>{prose}</Markdown>
        </div>
      ) : null}
      {body ?? (debug ? <ToolTrace part={part} /> : null)}
    </>
  );
}

function ToolPart(props: ToolPartProps) {
  const { part, debug, cards, interactive } = props;
  if (LEAD_TOOLS.has(getToolName(part))) {
    return <LeadToolPart {...props} />;
  }
  if (getToolName(part) === ASK_FOR_GEAR && cards && (part.state === "input-available" || part.state === "output-available")) {
    return (
      <div className="w-full px-1">
        <GearRequestCard
          input={(part.input ?? {}) as GearRequestInput}
          output={part.state === "output-available" ? (part.output as GearRequestOutput) : undefined}
          active={interactive}
          lenses={cards.lenses}
          signInReturnTo={cards.signInReturnTo}
          onAnswer={(output) => cards.answerGear(part.toolCallId, output)}
        />
      </div>
    );
  }
  const gate = signInGate(getToolName(part));
  if (gate && cards && "approval" in part && part.approval && !part.approval.isAutomatic) {
    const { id } = part.approval;
    return (
      <div className="w-full px-1">
        <SignInGate
          reason={gate}
          answered={part.state === "approval-requested" ? undefined : part.approval.approved}
          active={interactive}
          returnTo={cards.signInReturnTo}
          onAnswer={(approved) => cards.answerApproval(id, approved)}
        />
      </div>
    );
  }
  if (part.state === "output-available" && getToolName(part) === "prepareFeedback") {
    return <div className="w-full px-1"><FeedbackCard draft={part.output as FeedbackDraft} /></div>;
  }
  return debug ? <ToolTrace part={part} /> : null;
}

type ActivityKey = "thinking" | "gathering" | "composing";

const TOOL_ACTIVITY: Record<string, ActivityKey> = {
  queryLenses: "gathering",
  searchLensByName: "gathering",
  lensDetails: "gathering",
  queryBodies: "gathering",
  lensReviews: "gathering",
  inspectLensImages: "gathering",
  recommendLenses: "composing",
  listLenses: "composing",
  showLensImages: "composing",
};

function toolLabelKey(name: string): ActivityKey {
  return TOOL_ACTIVITY[name] ?? "thinking";
}

function activityKey(messages: AskIrisUIMessage[], busy: boolean, debug: boolean): ActivityKey | null {
  if (debug || !busy || messages.length === 0) {
    return null;
  }
  const last = messages[messages.length - 1];
  const lastPart = last.parts[last.parts.length - 1];
  // Streaming text, or a tool's lead, already shows the reply moving.
  if (last.role !== "user" && (lastPart?.type === "text" || leadOf(lastPart))) {
    return null;
  }
  // Between tool steps the last tool's label stays; only the start of a turn, before any tool, thinks.
  const lastTool = last.role === "user" ? undefined : last.parts.findLast(isToolUIPart);
  return lastTool ? toolLabelKey(getToolName(lastTool)) : "thinking";
}

const MIN_LABEL_MS = 500;

// A label stays up at least MIN_LABEL_MS before another replaces it; hiding and first showing are immediate.
function useHeldKey(key: ActivityKey | null): ActivityKey | null {
  const [held, setHeld] = useState<{ key: ActivityKey | null; since: number }>({ key, since: 0 });
  useEffect(() => {
    if (key === held.key) {
      // The first label's clock starts once it is on screen.
      if (key !== null && held.since === 0) {setHeld({ key, since: Date.now() });}
      return;
    }
    const wait = key === null || held.key === null ? 0 : held.since + MIN_LABEL_MS - Date.now();
    const apply = () => setHeld({ key, since: Date.now() });
    if (wait <= 0) {
      apply();
      return;
    }
    const timer = setTimeout(apply, wait);
    return () => clearTimeout(timer);
  }, [key, held]);
  return held.key;
}

const NO_CITATIONS = { byKey: new Map(), list: [] };

function hasVisibleCardTool(part: ToolUIPart | DynamicToolUIPart): boolean {
  if (part.state !== "output-available") {
    return false;
  }
  const name = getToolName(part);
  if (name === "prepareFeedback") {
    return true;
  }
  if (name === "recommendLenses") {
    const output = part.output as { recommendations?: unknown[] } | undefined;
    return Boolean(leadOf(part) || output?.recommendations?.length);
  }
  if (name === "listLenses") {
    const output = part.output as { lenses?: unknown[] } | undefined;
    return Boolean(leadOf(part) || output?.lenses?.length);
  }
  if (name === "showLensImages") {
    const output = part.output as { displayImages?: unknown[] } | undefined;
    return Boolean(leadOf(part) || output?.displayImages?.length);
  }
  return false;
}

function hasReplyContent(message: AskIrisUIMessage): boolean {
  return message.parts.some((part) => {
    if (part.type === "text") {
      return part.text.trim().length > 0;
    }
    return isToolUIPart(part) && hasVisibleCardTool(part);
  });
}

type ReplyPhase = "streaming" | "failed" | "settled";

function replyPhase(isLatest: boolean, turnStatus: TurnStatus): ReplyPhase {
  if (!isLatest || turnStatus === "idle") {
    return "settled";
  }
  return turnStatus === "busy" ? "streaming" : "failed";
}

export default function AskIrisThread({
  messages,
  debug = false,
  turnStatus = "idle",
  cards,
  onExpand,
}: {
  messages: AskIrisUIMessage[];
  debug?: boolean;
  turnStatus?: TurnStatus;
  cards?: ChatCardBinding;
  /** Widens the chat for content that does not fit; absent where the chat cannot widen. */
  onExpand?: () => void;
}) {
  const t = useTranslations("AskIris");
  const targets = useChatLinkTargets();
  const activeKey = useHeldKey(activityKey(messages, turnStatus === "busy", debug));
  const activity = activeKey ? t(activeKey) : null;
  const latestId = messages[messages.length - 1]?.id;
  // A reply that finished with user-visible content: it can be rated, and it counts toward the support card.
  const isCompletedReply = (message: AskIrisUIMessage, phase: ReplyPhase) =>
    message.role !== "user" &&
    phase === "settled" &&
    Boolean(message.metadata?.turnId) &&
    !message.parts.some(isAwaitingUserToolPart) &&
    hasReplyContent(message);
  const completedReplies = messages.filter((message) =>
    isCompletedReply(message, replyPhase(message.id === latestId, turnStatus)),
  );
  const support = useIrisTurnsSupport(turnStatus !== "busy" && completedReplies.length >= 2);
  const supportAfterId = completedReplies.at(-1)?.id;

  return (
    <>
      {messages.map((message, index) => {
        const isUser = message.role === "user";
        const citations = isUser ? null : messageCitations(messages, index);
        const isLatest = message.id === latestId;
        const phase = replyPhase(isLatest, turnStatus);
        const settled = phase === "settled";
        const streaming = phase === "streaming";
        const hasCatalog = citations ? usedCatalog(message) : false;
        const hasContent = isUser ? true : hasReplyContent(message);
        const showSources = Boolean(
          citations && settled && hasContent && (citations.list.length > 0 || hasCatalog),
        );
        const showFeedback = isCompletedReply(message, phase);
        const modelLabel = !isUser && settled ? (message.metadata?.model ?? null) : null;
        const rawActions: ReplyAction[] = [];
        const canResolve = targets
          ? (action: ReplyAction) => canResolveReplyAction(action, targets.lenses)
          : undefined;
        const renderedParts = message.parts.map((part, i) => {
          const key = `${message.id}-${i}`;
          if (part.type === "text") {
            if (isUser) {
              return (
                <div
                  key={key}
                  className="bg-primary text-primary-foreground max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap"
                >
                  {part.text}
                </div>
              );
            }
            const { markdown, actions } = extractReplyActions(part.text, {
              canResolve,
              streaming,
            });
            rawActions.push(...actions);
            if (!markdown) {
              return null;
            }
            return (
              <div key={key} className="text-foreground w-full px-1 text-sm">
                <Markdown>{markdown}</Markdown>
              </div>
            );
          }
          if (isToolUIPart(part)) {
            return (
              <ToolPart
                key={key}
                part={part}
                debug={debug}
                cards={cards}
                interactive={isLatest && settled}
                streaming={streaming}
                onExpand={onExpand}
              />
            );
          }
          return null;
        });
        const replyActions = dedupeReplyActions(rawActions);
        return (
          <div
            key={message.id}
            // empty:hidden avoids a 16px space-y-4 gap while an assistant message holds only hidden tool calls.
            className={`flex flex-col gap-1 empty:hidden ${isUser ? "items-end" : "items-start"}`}
          >
            <CitationsProvider citations={citations ?? NO_CITATIONS}>
            {renderedParts}
            </CitationsProvider>
            {!isUser ? <ReplyActionBar actions={replyActions} /> : null}
            {showSources || showFeedback || modelLabel ? (
              <div className="mt-2.5 flex w-full flex-col gap-2.5 border-t border-zinc-100 px-1 pt-2.5">
                {showSources && citations ? <SourceList list={citations.list} catalog={hasCatalog} /> : null}
                {showFeedback ? <ResponseFeedback responseMessageId={message.id} /> : null}
                {message.id === supportAfterId ? support : null}
                {modelLabel ? <span className="font-mono text-[10px] text-zinc-400">{modelLabel}</span> : null}
              </div>
            ) : null}
          </div>
        );
      })}
      {activity ? (
        <div className="text-muted-foreground flex items-center gap-2 px-1 py-1 text-sm">
          <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden />
          <span>{activity}</span>
        </div>
      ) : null}
    </>
  );
}
