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

const EMPTY_STREAM_USAGE: StreamUsage = {
  inputTokens: { total: undefined, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};

export class InterruptedStreamError extends Error {
  readonly usage: StreamUsage | undefined;

  constructor(usage?: StreamUsage) {
    super("Upstream stream interrupted");
    this.name = "InterruptedStreamError";
    this.usage = usage;
  }
}

function hasStepOutput(part: StreamPart): boolean {
  switch (part.type) {
    case "text-delta":
    case "reasoning-delta":
    case "tool-input-delta":
      return part.delta.length > 0;
    case "tool-call":
    case "tool-result":
    case "file":
    case "reasoning-file":
    case "source":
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
 * Turns silent upstream interruptions (premature EOF or DeepSeek `aborted` /
 * `insufficient_system_resource` finishes without an error chunk) into an explicit stream error
 * so the client surfaces Retry and the route skips saving a blank or truncated reply.
 */
export function failOnInterruptedStream(model: WrappedModel): LanguageModel {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream, params }) => {
        const result = await doStream();
        let phase: "idle" | "output" | "errored" | "finished" = "idle";

        const stream = result.stream.pipeThrough(
          new TransformStream<StreamPart, StreamPart>({
            transform(part, controller) {
              if (part.type === "error") {
                if (phase !== "finished") {
                  phase = "errored";
                }
                controller.enqueue(part);
                return;
              }
              if (part.type === "finish") {
                const hadError = phase === "errored";
                phase = "finished";
                if (!params.abortSignal?.aborted && isUpstreamInterruptedFinish(part.finishReason)) {
                  // Emit the error chunk first so the client enters its retry error state, then
                  // emit a terminal `interrupted` finish chunk so `streamText` keeps usage and
                  // stops instead of starting another step after a truncated tool call.
                  if (!hadError) {
                    controller.enqueue({ type: "error", error: new InterruptedStreamError(part.usage) });
                  }
                  controller.enqueue({
                    ...part,
                    finishReason: { unified: "interrupted", raw: part.finishReason.raw },
                  });
                  return;
                }
                controller.enqueue(part);
                return;
              }
              if (phase === "idle" && hasStepOutput(part)) {
                phase = "output";
              }
              controller.enqueue(part);
            },
            flush(controller) {
              if (!params.abortSignal?.aborted && (phase === "output" || phase === "errored")) {
                if (phase === "output") {
                  controller.enqueue({ type: "error", error: new InterruptedStreamError() });
                }
                controller.enqueue({
                  type: "finish",
                  finishReason: { unified: "interrupted", raw: undefined },
                  usage: EMPTY_STREAM_USAGE,
                });
              }
            },
          }),
        );

        return { ...result, stream };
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
  return failOnInterruptedStream(inlineImageUrls(createProviderModel(choice)));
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

