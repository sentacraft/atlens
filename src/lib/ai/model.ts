import { deepseek } from "@ai-sdk/deepseek";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { wrapLanguageModel, type LanguageModel } from "ai";
import {
  DEFAULT_AGENT_MODEL_PRESET,
  type AgentModelPreset,
  type AgentReasoning,
} from "@/lib/ai/model-presets";

type WrappedModel = Extract<Parameters<typeof wrapLanguageModel>[0]["model"], { specificationVersion: "v4" }>;
type StreamPart =
  Awaited<ReturnType<WrappedModel["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part : never;
type StreamUsage = Extract<StreamPart, { type: "finish" }>["usage"];
type StreamFinishReason = Extract<StreamPart, { type: "finish" }>["finishReason"];

// Production runs the first preset. AGENT_MODEL ("provider:modelId") is an optional local
// override and is unset in production; a Test Hook preset, development only, wins over both
// for one turn. Qwen goes through Alibaba's own endpoint, not a gateway: the promotional
// rate and free allowance exist only on first-party billing.

export interface AgentModelChoice {
  provider: string;
  modelId: string;
  reasoning: AgentReasoning;
}

export interface AgentModelInfo {
  provider: string;
  modelId: string;
  temperature: number | undefined;
  overridden: boolean;
}

export function agentModelInfo(): AgentModelInfo {
  const choice = activeAgentModel();
  return {
    provider: choice.provider,
    modelId: choice.modelId,
    temperature: agentTemperature(choice),
    overridden: Boolean(process.env.AGENT_MODEL),
  };
}

export function activeAgentModel(preset?: AgentModelPreset): AgentModelChoice {
  if (preset) {
    return preset;
  }
  const override = process.env.AGENT_MODEL;
  if (!override) {
    return DEFAULT_AGENT_MODEL_PRESET;
  }
  const sep = override.indexOf(":");
  const provider = override.slice(0, sep);
  return { provider, modelId: override.slice(sep + 1), reasoning: "off" };
}

/** A preset's label, or the bare model name when AGENT_MODEL picked it. */
export function agentModelLabel(choice: AgentModelChoice): string {
  return "label" in choice && typeof choice.label === "string"
    ? choice.label
    : `${choice.provider}:${choice.modelId} · reasoning ${choice.reasoning}`;
}

const OPENAI_EFFORT = { off: "none", low: "low", on: "medium" } as const;

const DEEPSEEK_THINKING = {
  off: { thinking: { type: "disabled" } },
  low: { thinking: { type: "enabled" }, reasoningEffort: "low" },
  on: { thinking: { type: "enabled" }, reasoningEffort: "high" },
} as const;

const OPENROUTER_REASONING = {
  off: { enabled: false },
  low: { effort: "low" },
  on: { enabled: true },
} as const;

const DASHSCOPE_THINKING = {
  off: { enable_thinking: false },
  low: { enable_thinking: true, thinking_budget: 1024 },
  on: { enable_thinking: true },
} as const;

const ZHIPU_THINKING = {
  off: { type: "disabled" },
  low: { type: "enabled" },
  on: { type: "enabled" },
} as const;

/** The model plus the per-call settings `streamText` needs for it. */
export function agentCallSettings(choice: AgentModelChoice) {
  return {
    model: getAgentModel(choice),
    temperature: agentTemperature(choice),
    providerOptions: {
      openai: { reasoningEffort: OPENAI_EFFORT[choice.reasoning] },
      deepseek: DEEPSEEK_THINKING[choice.reasoning],
    },
  } as const;
}

// Reasoning modes reject or ignore a temperature, so it is sent only without reasoning.
function agentTemperature(choice: AgentModelChoice): number | undefined {
  return choice.reasoning === "off" ? AGENT_TEMPERATURE : undefined;
}

// Without this, OpenAI-compatible providers JSON-stringify tool image bytes as text tokens instead
// of structured image_url parts.
const MULTI_PART_TOOL_RESULTS = { supportsMultiPartToolContent: true } as const;

const MAX_INTERRUPTED_STEP_RETRIES = 1;

const EMPTY_STREAM_USAGE: StreamUsage = {
  inputTokens: { total: undefined, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};

export class InterruptedStreamError extends Error {
  constructor() {
    super("Upstream stream interrupted");
    this.name = "InterruptedStreamError";
  }
}

function addOptionalCount(a: number | undefined, b: number | undefined): number | undefined {
  return a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
}

function addStreamUsage(a: StreamUsage | undefined, b: StreamUsage | undefined): StreamUsage {
  if (!a) {
    return b ?? EMPTY_STREAM_USAGE;
  }
  if (!b) {
    return a;
  }
  return {
    inputTokens: {
      total: addOptionalCount(a.inputTokens.total, b.inputTokens.total),
      noCache: addOptionalCount(a.inputTokens.noCache, b.inputTokens.noCache),
      cacheRead: addOptionalCount(a.inputTokens.cacheRead, b.inputTokens.cacheRead),
      cacheWrite: addOptionalCount(a.inputTokens.cacheWrite, b.inputTokens.cacheWrite),
    },
    outputTokens: {
      total: addOptionalCount(a.outputTokens.total, b.outputTokens.total),
      text: addOptionalCount(a.outputTokens.text, b.outputTokens.text),
      reasoning: addOptionalCount(a.outputTokens.reasoning, b.outputTokens.reasoning),
    },
  };
}

function isReasoningPart(part: StreamPart): boolean {
  return part.type === "reasoning-start" || part.type === "reasoning-delta" || part.type === "reasoning-end";
}

function isVisibleStepPart(part: StreamPart): boolean {
  switch (part.type) {
    case "text-start":
    case "text-delta":
    case "text-end":
    case "tool-input-start":
    case "tool-input-delta":
    case "tool-input-end":
    case "tool-call":
    case "tool-result":
    case "tool-approval-request":
    case "reasoning-file":
    case "file":
    case "source":
    case "custom":
      return true;
    default:
      return false;
  }
}

function isUpstreamInterruptedFinish(finishReason: StreamFinishReason): boolean {
  // DeepSeek maps premature EOF to `interrupted`, `insufficient_system_resource` to `error`
  // without an error chunk, and explicit upstream `aborted` to `{ unified: "other", raw: "aborted" }`.
  return (
    finishReason.unified === "interrupted" ||
    finishReason.unified === "error" ||
    finishReason.raw === "aborted"
  );
}

/**
 * Retries a step once when the upstream stream drops silently or ends with an upstream
 * interruption (`interrupted`, `aborted`, or finish-only `error`) before any user-visible output
 * has been emitted. Buffers only hidden reasoning while a retry is still possible so failed
 * thoughts never leak into saved messages or subsequent provider requests, and never buffers tool
 * inputs so lead intros keep streaming immediately.
 */
export function withInterruptedStreamRetry(model: WrappedModel): LanguageModel {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream, params }) => {
        const initial = await doStream();
        let reader = initial.stream.getReader();
        let retries = 0;
        let hasVisibleOutput = false;
        let sawErrorChunk = false;
        let sawFinish = false;
        let cancelled = false;
        let bufferedReasoning: StreamPart[] = [];
        let discardedUsage: StreamUsage | undefined;
        const openReasoningIds = new Set<string>();
        const openTextIds = new Set<string>();

        const isStopped = () => cancelled || params.abortSignal?.aborted === true;

        const enqueueTracked = (
          controller: ReadableStreamDefaultController<StreamPart>,
          part: StreamPart,
        ) => {
          if (part.type === "reasoning-start") {
            openReasoningIds.add(part.id);
          } else if (part.type === "reasoning-end") {
            openReasoningIds.delete(part.id);
          } else if (part.type === "text-start") {
            openTextIds.add(part.id);
          } else if (part.type === "text-end") {
            openTextIds.delete(part.id);
          }
          controller.enqueue(part);
        };

        const flushBufferedReasoning = (
          controller: ReadableStreamDefaultController<StreamPart>,
        ) => {
          for (const part of bufferedReasoning) {
            enqueueTracked(controller, part);
          }
          bufferedReasoning = [];
        };

        const closeOpenParts = (controller: ReadableStreamDefaultController<StreamPart>) => {
          for (const id of openReasoningIds) {
            controller.enqueue({ type: "reasoning-end", id });
          }
          openReasoningIds.clear();
          for (const id of openTextIds) {
            controller.enqueue({ type: "text-end", id });
          }
          openTextIds.clear();
        };

        const failInterrupted = (
          controller: ReadableStreamDefaultController<StreamPart>,
          usage: StreamUsage | undefined,
          rawFinishReason: string | undefined,
        ) => {
          bufferedReasoning = [];
          closeOpenParts(controller);
          // Emit the error chunk first so the client enters its retry error state, then emit a
          // terminal `interrupted` finish chunk so `streamText` preserves usage and stops instead
          // of starting another step after a truncated tool call.
          controller.enqueue({ type: "error", error: new InterruptedStreamError() });
          controller.enqueue({
            type: "finish",
            finishReason: { unified: "interrupted", raw: rawFinishReason },
            usage: addStreamUsage(discardedUsage, usage),
          });
          controller.close();
        };

        const attemptRetry = async (
          controller: ReadableStreamDefaultController<StreamPart>,
          usage: StreamUsage | undefined,
        ): Promise<boolean> => {
          discardedUsage = addStreamUsage(discardedUsage, usage);
          bufferedReasoning = [];
          closeOpenParts(controller);
          await reader.cancel().catch(() => {});
          if (isStopped()) {
            controller.close();
            return false;
          }
          retries += 1;
          try {
            const retryResult = await doStream();
            if (isStopped()) {
              await retryResult.stream.cancel().catch(() => {});
              controller.close();
              return false;
            }
            reader = retryResult.stream.getReader();
            return true;
          } catch (error) {
            if (isStopped()) {
              controller.error(error);
              return false;
            }
            controller.enqueue({ type: "error", error });
            controller.close();
            return false;
          }
        };

        const stream = new ReadableStream<StreamPart>({
          async pull(controller) {
            while (true) {
              let next: ReadableStreamReadResult<StreamPart>;
              try {
                next = await reader.read();
              } catch (error) {
                controller.error(error);
                return;
              }
              if (next.done) {
                if (!sawFinish && !sawErrorChunk && !isStopped() && (bufferedReasoning.length > 0 || hasVisibleOutput)) {
                  if (!hasVisibleOutput && retries < MAX_INTERRUPTED_STEP_RETRIES) {
                    if (await attemptRetry(controller, undefined)) {
                      continue;
                    }
                    return;
                  }
                  failInterrupted(controller, undefined, undefined);
                  return;
                }
                flushBufferedReasoning(controller);
                controller.close();
                return;
              }
              const part = next.value;
              if (retries > 0 && part.type === "stream-start") {
                continue;
              }
              if (part.type === "error") {
                sawErrorChunk = true;
                flushBufferedReasoning(controller);
                controller.enqueue(part);
                return;
              }
              if (part.type === "finish") {
                sawFinish = true;
                if (!sawErrorChunk && isUpstreamInterruptedFinish(part.finishReason)) {
                  if (isStopped()) {
                    flushBufferedReasoning(controller);
                    controller.enqueue({ ...part, usage: addStreamUsage(discardedUsage, part.usage) });
                    return;
                  }
                  if (!hasVisibleOutput && retries < MAX_INTERRUPTED_STEP_RETRIES) {
                    sawFinish = false;
                    if (await attemptRetry(controller, part.usage)) {
                      continue;
                    }
                    return;
                  }
                  failInterrupted(controller, part.usage, part.finishReason.raw);
                  return;
                }
                flushBufferedReasoning(controller);
                controller.enqueue(
                  discardedUsage ? { ...part, usage: addStreamUsage(discardedUsage, part.usage) } : part,
                );
                return;
              }
              if (isReasoningPart(part) && !hasVisibleOutput && !sawErrorChunk && retries < MAX_INTERRUPTED_STEP_RETRIES) {
                bufferedReasoning.push(part);
                continue;
              }
              if (isVisibleStepPart(part)) {
                hasVisibleOutput = true;
                flushBufferedReasoning(controller);
              }
              enqueueTracked(controller, part);
              return;
            }
          },
          cancel(reason) {
            cancelled = true;
            return reader.cancel(reason);
          },
        });

        return { ...initial, stream };
      },
    },
  });
}

function inlineImageUrls(model: WrappedModel): WrappedModel {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      overrideSupportedUrls: () => ({}),
    },
  });
}

function createProviderModel({ provider, modelId, reasoning }: AgentModelChoice) {
  switch (provider) {
    case "deepseek":
      return deepseek(modelId);
    case "openai":
      return openai(modelId);
    case "google":
      // Not an OpenAI-compatible shim: it drops Gemini 3's thought signatures, which tool
      // calling needs echoed back.
      return google(modelId);
    case "zhipu":
      // Reasoning is on unless disabled: 14.8s to first token instead of 0.8s, on every step.
      // GLM-5.3-Flash accepts only "enabled".
      return createOpenAICompatible({
        name: "zhipu",
        ...MULTI_PART_TOOL_RESULTS,
        baseURL: "https://open.bigmodel.cn/api/paas/v4",
        apiKey: process.env.ZHIPU_API_KEY,
        transformRequestBody: (args) => ({ ...args, thinking: ZHIPU_THINKING[reasoning] }),
      }).chatModel(modelId);
    case "dashscope":
      // Reasoning is on unless disabled, adding ~10s to first token on every step.
      return createOpenAICompatible({
        name: "dashscope",
        ...MULTI_PART_TOOL_RESULTS,
        baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
        apiKey: process.env.DASHSCOPE_API_KEY,
        transformRequestBody: (args) => ({ ...args, ...DASHSCOPE_THINKING[reasoning] }),
      }).chatModel(modelId);
    case "openrouter":
      // OpenRouter ignores vendor reasoning flags such as `thinking`; only its own field works.
      return createOpenAICompatible({
        name: "openrouter",
        ...MULTI_PART_TOOL_RESULTS,
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: process.env.OPENROUTER_API_KEY,
        transformRequestBody: (args) => ({ ...args, reasoning: OPENROUTER_REASONING[reasoning] }),
      }).chatModel(modelId);
    default:
      throw new Error(
        `AGENT_MODEL has an unknown provider "${provider}" (expected ${Object.keys(KEY_VAR).join("|")})`,
      );
  }
}

export function getAgentModel(choice: AgentModelChoice): LanguageModel {
  return withInterruptedStreamRetry(inlineImageUrls(createProviderModel(choice)));
}

// Provider constructors do not throw on a missing key; the error would surface mid-stream,
// too late for a clean 500, so the route checks these first.
const KEY_VAR: Record<string, string> = {
  deepseek: "DEEPSEEK_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  zhipu: "ZHIPU_API_KEY",
  dashscope: "DASHSCOPE_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};

export function missingAgentModelKey(choice: AgentModelChoice): string | null {
  const keyVar = KEY_VAR[choice.provider];
  return keyVar && !process.env[keyVar] ? keyVar : null;
}

// https://api-docs.deepseek.com/quick_start/parameter_settings/
export const AGENT_TEMPERATURE = 0;

