import { deepseek } from "@ai-sdk/deepseek";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { wrapLanguageModel, type LanguageModel } from "ai";

type WrappedModel = Extract<Parameters<typeof wrapLanguageModel>[0]["model"], { specificationVersion: "v4" }>;
type StreamPart =
  Awaited<ReturnType<WrappedModel["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part : never;
import {
  DEFAULT_AGENT_MODEL_PRESET,
  type AgentModelPreset,
  type AgentReasoning,
} from "@/lib/ai/model-presets";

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

export class InterruptedStreamError extends Error {
  constructor() {
    super("Upstream stream interrupted");
    this.name = "InterruptedStreamError";
  }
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
    case "file":
    case "source":
      return true;
    default:
      return false;
  }
}

function remapRetryReasoningId(part: StreamPart, retryAttempt: number): StreamPart {
  if (retryAttempt === 0) {
    return part;
  }
  if (part.type === "reasoning-start" || part.type === "reasoning-delta" || part.type === "reasoning-end") {
    return { ...part, id: `${part.id}-retry-${retryAttempt}` };
  }
  return part;
}

/**
 * Retries a step once when the upstream stream drops silently with `finishReason: "interrupted"`
 * before any user-visible output has been emitted. Unlike `streamText`'s `streamRetries`, this
 * never buffers tool inputs so lead intros keep streaming immediately.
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
        const openReasoningIds = new Set<string>();
        const openTextIds = new Set<string>();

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
                controller.close();
                return;
              }
              const part = next.value;
              if (retries > 0 && part.type === "stream-start") {
                continue;
              }
              if (part.type === "finish" && part.finishReason.unified === "interrupted") {
                if (params.abortSignal?.aborted) {
                  controller.enqueue(part);
                  return;
                }
                if (!hasVisibleOutput && retries < MAX_INTERRUPTED_STEP_RETRIES) {
                  closeOpenParts(controller);
                  await reader.cancel().catch(() => {});
                  retries += 1;
                  try {
                    const retryResult = await doStream();
                    reader = retryResult.stream.getReader();
                  } catch (error) {
                    if (params.abortSignal?.aborted) {
                      controller.error(error);
                      return;
                    }
                    controller.enqueue({ type: "error", error });
                    controller.close();
                    return;
                  }
                  continue;
                }
                closeOpenParts(controller);
                controller.enqueue({ type: "error", error: new InterruptedStreamError() });
                controller.close();
                return;
              }
              const remapped = remapRetryReasoningId(part, retries);
              if (remapped.type === "reasoning-start") {
                openReasoningIds.add(remapped.id);
              } else if (remapped.type === "reasoning-end") {
                openReasoningIds.delete(remapped.id);
              } else if (remapped.type === "text-start") {
                openTextIds.add(remapped.id);
              } else if (remapped.type === "text-end") {
                openTextIds.delete(remapped.id);
              }
              if (isVisibleStepPart(remapped)) {
                hasVisibleOutput = true;
              }
              controller.enqueue(remapped);
              return;
            }
          },
          cancel(reason) {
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

