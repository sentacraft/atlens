"use client";

import { Chat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { askIrisChatRequestBody } from "@/lib/askiris/chat-request";
import { askIrisMessageMetadataSchema, type AskIrisUIMessage } from "@/lib/askiris/message-metadata";
import { isAwaitingUserToolPart } from "@/lib/askiris/tool-parts";
import { MODEL_PRESET_HEADER } from "@/lib/ai/model-presets";

let modelPreset: string | undefined;

/** Development only: the Test Hook model preset sent with each turn, or undefined for the default. */
export function setModelPreset(id: string | undefined) {
  modelPreset = id;
}

const transport = new DefaultChatTransport<AskIrisUIMessage>({
  prepareSendMessagesRequest: ({ id, messages, body, headers }) => ({
    body: askIrisChatRequestBody({ id, messages, body }),
    headers: modelPreset ? { ...headers, [MODEL_PRESET_HEADER]: modelPreset } : headers,
  }),
});

interface Entry {
  chat: Chat<AskIrisUIMessage>;
  seed: AskIrisUIMessage[];
}

// The tab's chats by conversation id, so a second view of a conversation (the panel going
// full screen) can share its chat.
const entries = new Map<string, Entry>();

function isReplying(chat: Chat<AskIrisUIMessage>) {
  return chat.status === "submitted" || chat.status === "streaming";
}

/**
 * The conversation's chat while it is still replying in this tab. The server saves a turn
 * only when its reply ends, so until then another view must join this chat instead of loading.
 */
export function replyingChat(id: string): Chat<AskIrisUIMessage> | undefined {
  const entry = entries.get(id);
  return entry && isReplying(entry.chat) ? entry.chat : undefined;
}

function hasPendingCard(messages: AskIrisUIMessage[]) {
  const last = messages.at(-1);
  return last?.role === "assistant" && last.parts.some(isAwaitingUserToolPart);
}

const answeredApprovals = new WeakMap<Chat<AskIrisUIMessage>, Set<string>>();

function hasLocalApprovalAnswer(chat: Chat<AskIrisUIMessage>, seed: AskIrisUIMessage[]) {
  const answered = answeredApprovals.get(chat);
  if (!answered) {return false;}
  return chat.messages.some((message) => message.parts.some((part) =>
    isToolUIPart(part) && "approval" in part && part.approval && answered.has(part.approval.id) &&
    !seed.find((item) => item.id === message.id)?.parts.some((saved) =>
      isToolUIPart(saved) && saved.toolCallId === part.toolCallId &&
      (saved.state === "approval-responded" || saved.state === "output-available" || saved.state === "output-error" || saved.state === "output-denied"),
    ),
  ));
}

/** A remounted approval card must not submit the same decision twice. */
export function completeApproval(chat: Chat<AskIrisUIMessage>, approvalId: string, approved: boolean, body: Record<string, unknown>) {
  const last = chat.messages.at(-1);
  const pending = last?.role === "assistant" && last.parts.some((part) => isToolUIPart(part) &&
    part.state === "approval-requested" && !part.approval.isAutomatic && part.approval.id === approvalId);
  const answered = answeredApprovals.get(chat) ?? new Set<string>();
  if (!pending || answered.has(approvalId)) {return;}
  // The SDK queues state updates; another view can answer before that queue runs.
  answered.add(approvalId);
  answeredApprovals.set(chat, answered);
  void chat.addToolApprovalResponse({ id: approvalId, approved, options: { body } });
}

export function retryChat(chat: Chat<AskIrisUIMessage>, body: Record<string, unknown>) {
  const last = chat.messages.at(-1);
  const hasApprovalAnswer = last?.role === "assistant" && last.parts.some((part) =>
    isToolUIPart(part) && "approval" in part && part.approval?.approved !== undefined,
  );
  // Regeneration removes the assistant message, including the user's approval decision.
  return hasApprovalAnswer ? chat.sendMessage(undefined, { body }) : chat.regenerate({ body });
}

let lastConversationId: string | undefined;

/** Records the conversation last shown with messages in this tab, which Iris picks up on opening. */
export function rememberConversation(id: string) {
  lastConversationId = id;
}

/** Drops a deleted conversation, so no opening picks it up. */
export function forgetConversation(id: string) {
  if (lastConversationId === id) {
    lastConversationId = undefined;
  }
}

export function rememberedConversationId(): string | undefined {
  return lastConversationId;
}

/**
 * The conversation still replying in this tab, if any. Opening the Ask Iris page with nothing to
 * hand in shows it rather than a new conversation, as reopening the panel does.
 */
export function replyingConversationId(): string | undefined {
  for (const [id, entry] of entries) {
    if (isReplying(entry.chat)) {
      return id;
    }
  }
  return undefined;
}

function isLiveEntry(entry: Entry): boolean {
  return (
    isReplying(entry.chat) ||
    hasPendingCard(entry.chat.messages) ||
    hasLocalApprovalAnswer(entry.chat, entry.seed)
  );
}

function canReuseChat(existing: Entry, seed: AskIrisUIMessage[]): boolean {
  if (existing.seed === seed || isReplying(existing.chat) || hasLocalApprovalAnswer(existing.chat, seed)) {
    return true;
  }
  if (!hasPendingCard(existing.chat.messages)) {
    return false;
  }
  if (seed.length === 0) {
    return true;
  }
  return hasPendingCard(seed) && existing.chat.messages.at(-1)?.id === seed.at(-1)?.id;
}

/** The chat for a conversation shown from `seed`: the one replying, else a new one. */
export function openChat(id: string, seed: AskIrisUIMessage[]): Chat<AskIrisUIMessage> {
  // Module state outlives a request on the server; only the browser tab keeps chats.
  if (typeof window === "undefined") {
    return createChat(id, seed);
  }
  const existing = entries.get(id);
  if (existing && canReuseChat(existing, seed)) {
    existing.seed = seed;
    return existing.chat;
  }
  for (const [key, entry] of entries) {
    if (!isLiveEntry(entry)) {
      entries.delete(key);
    }
  }
  const chat = createChat(id, seed);
  entries.set(id, { chat, seed });
  return chat;
}

function createChat(id: string, seed: AskIrisUIMessage[]) {
  return new Chat<AskIrisUIMessage>({
    id,
    messages: seed,
    transport,
    generateId: () => crypto.randomUUID(),
    messageMetadataSchema: askIrisMessageMetadataSchema,
    // The answer to a card the turn paused on goes straight back to Iris, which carries on.
    sendAutomaticallyWhen: (options) =>
      lastAssistantMessageIsCompleteWithToolCalls(options) || lastAssistantMessageIsCompleteWithApprovalResponses(options),
  });
}
