import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { generateText, streamText } from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import {
  activeAgentModel,
  agentCallSettings,
  agentModelLabel,
  failOnInterruptedStream,
  getAgentModel,
  InterruptedStreamError,
  missingAgentModelKey,
} from "../model";
import { findAgentModelPreset } from "../model-presets";

type LanguageModelV4StreamPart =
  Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part : never;

// The chat route refuses a turn when the model it is about to call has no key. The
// check has to follow AGENT_MODEL rather than name one provider: with a hardcoded
// DEEPSEEK_API_KEY it passed while an override pointed at a provider whose key was
// missing, and the turn then failed mid-stream instead of at the door.

const AGENT_KEYS = [
  "AGENT_MODEL",
  "DASHSCOPE_API_KEY",
  "DEEPSEEK_API_KEY",
  "OPENAI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENROUTER_API_KEY",
  "ZHIPU_API_KEY",
] as const;

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of AGENT_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of AGENT_KEYS) {
    if (saved[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = saved[key];
    }
  }
});

describe("missingAgentModelKey", () => {
  it("names the default provider's key when nothing overrides it", () => {
    expect(missingAgentModelKey(activeAgentModel())).toBe("DEEPSEEK_API_KEY");
    process.env.DEEPSEEK_API_KEY = "set";
    expect(missingAgentModelKey(activeAgentModel())).toBeNull();
  });

  it("follows the override rather than the default provider", () => {
    // The deployed provider's key is present; the overridden one's is not.
    process.env.DEEPSEEK_API_KEY = "set";
    process.env.AGENT_MODEL = "google:gemini-3.5-flash-lite";
    expect(missingAgentModelKey(activeAgentModel())).toBe("GOOGLE_GENERATIVE_AI_API_KEY");
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "set";
    expect(missingAgentModelKey(activeAgentModel())).toBeNull();
  });

  it("has nothing to check for a provider it does not know, which getAgentModel rejects", () => {
    process.env.AGENT_MODEL = "anthropic:claude";
    expect(missingAgentModelKey(activeAgentModel())).toBeNull();
    expect(() => getAgentModel(activeAgentModel())).toThrow(/unknown provider/);
  });
});

describe("activeAgentModel", () => {
  it("lets a Test Hook preset win over AGENT_MODEL", () => {
    process.env.AGENT_MODEL = "google:gemini-3.5-flash-lite";
    expect(activeAgentModel(findAgentModelPreset("gpt-6-luna-low"))).toMatchObject({
      provider: "openai",
      modelId: "gpt-6-luna",
      reasoning: "low",
    });
  });
});

describe("agentCallSettings", () => {
  it("sends a temperature only when reasoning is off", () => {
    process.env.OPENAI_API_KEY = "set";
    expect(agentCallSettings(activeAgentModel(findAgentModelPreset("gpt-6-luna")))).toMatchObject({
      temperature: 0,
      providerOptions: { openai: { reasoningEffort: "none" } },
    });
    const low = agentCallSettings(activeAgentModel(findAgentModelPreset("gpt-6-luna-low")));
    expect(low.temperature).toBeUndefined();
    expect(low.providerOptions.openai.reasoningEffort).toBe("low");
  });

  it("turns DeepSeek reasoning off and on with its own flag", () => {
    process.env.DEEPSEEK_API_KEY = "set";
    expect(agentCallSettings(activeAgentModel(findAgentModelPreset("deepseek-flash"))).providerOptions.deepseek).toEqual({
      thinking: { type: "disabled" },
    });
    expect(agentCallSettings(activeAgentModel(findAgentModelPreset("deepseek-flash-on"))).providerOptions.deepseek).toEqual({
      thinking: { type: "enabled" },
      reasoningEffort: "high",
    });
  });
});

describe("agentModelLabel", () => {
  it("names a preset by its label and an AGENT_MODEL pick by provider and model", () => {
    expect(agentModelLabel(activeAgentModel(findAgentModelPreset("qwen3.8-flash")))).toBe("qwen3.8-flash · no reasoning");
    process.env.AGENT_MODEL = "deepseek:deepseek-flash";
    expect(agentModelLabel(activeAgentModel())).toBe("deepseek:deepseek-flash · reasoning off");
  });
});

describe("image tool results", () => {
  const IMAGE_URL = "https://images.atlens.app/lens-images/x/005.webp";
  const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

  async function sentToolCall(provider: string, providerOptions?: { deepseek: { imageDetail: string } }) {
    process.env.DEEPSEEK_API_KEY = "set";
    process.env.DASHSCOPE_API_KEY = "set";
    process.env.ZHIPU_API_KEY = "set";
    process.env.OPENROUTER_API_KEY = "set";
    process.env.OPENAI_API_KEY = "set";
    const requests: { url: string; body?: string }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
      if (url === IMAGE_URL) {
        return new Response(WEBP_BYTES, { headers: { "content-type": "image/webp" } });
      }
      if (url.endsWith("/responses")) {
        return new Response(JSON.stringify({
          id: "resp_1",
          created_at: 0,
          model: "m",
          output: [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: "ok", annotations: [] }] }],
          usage: { input_tokens: 1, output_tokens: 1 },
        }), { headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({
        id: "r",
        created: 0,
        model: "m",
        choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }), { headers: { "content-type": "application/json" } });
    });

    await generateText({
      model: getAgentModel({ provider, modelId: "m", reasoning: "off" }),
      messages: [
        { role: "user", content: "Show the chart." },
        { role: "assistant", content: [{ type: "tool-call", toolCallId: "c1", toolName: "inspectLensImages", input: {} }] },
        {
          role: "tool",
          content: [{
            type: "tool-result",
            toolCallId: "c1",
            toolName: "inspectLensImages",
            output: {
              type: "content",
              value: [
                { type: "text", text: "Image a:image-005:" },
                { type: "file", mediaType: "image/webp", data: { type: "url", url: new URL(IMAGE_URL) }, providerOptions },
              ],
            },
          }],
        },
      ],
    });
    return requests;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["deepseek", "dashscope", "zhipu", "openrouter"])("fetches lens images on the Worker and sends data URLs to %s", async (provider) => {
    const requests = await sentToolCall(provider, provider === "deepseek" ? { deepseek: { imageDetail: "original" } } : undefined);
    expect(requests.map(({ url }) => url)).toContain(IMAGE_URL);
    const chat = requests.find(({ url }) => url.endsWith("/chat/completions"));
    const body = JSON.parse(chat?.body ?? "{}") as { messages: { role: string; content: unknown }[] };
    const toolContent = body.messages.find(({ role }) => role === "tool")?.content;
    expect(toolContent).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: "image_url",
        image_url: expect.objectContaining({
          url: expect.stringMatching(/^data:image\/webp;base64,/),
          ...(provider === "deepseek" ? { detail: "original" } : {}),
        }),
      }),
    ]));
    expect(JSON.stringify(toolContent)).not.toContain(IMAGE_URL);
  });

  it("fetches lens images on the Worker and sends inline data URLs to openai", async () => {
    const requests = await sentToolCall("openai");
    expect(requests.map(({ url }) => url)).toContain(IMAGE_URL);
    const responseReq = requests.find(({ url }) => url.endsWith("/responses"));
    expect(responseReq?.body).toContain("data:image/webp;base64,");
    expect(responseReq?.body).not.toContain(IMAGE_URL);
  });
});

describe("failOnInterruptedStream", () => {
  const usage = {
    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 5, text: 5, reasoning: 0 },
  };

  function streamChunks(chunks: LanguageModelV4StreamPart[]) {
    return {
      stream: simulateReadableStream<LanguageModelV4StreamPart>({
        chunks: [{ type: "stream-start", warnings: [] }, ...chunks],
      }),
    };
  }

  it.each([
    { label: "premature EOF (interrupted)", finishReason: { unified: "interrupted" as const, raw: undefined } },
    { label: "DeepSeek upstream aborted", finishReason: { unified: "other" as const, raw: "aborted" } },
    { label: "DeepSeek insufficient_system_resource", finishReason: { unified: "error" as const, raw: "insufficient_system_resource" } },
  ])("turns $label into InterruptedStreamError and keeps usage", async ({ finishReason }) => {
    let calls = 0;
    const errors: unknown[] = [];
    const base = new MockLanguageModelV4({
      doStream: async () => {
        calls += 1;
        return streamChunks([
          { type: "reasoning-start", id: "reasoning-0" },
          { type: "reasoning-delta", id: "reasoning-0", delta: "Cut off" },
          { type: "reasoning-end", id: "reasoning-0" },
          { type: "finish", finishReason, usage },
        ]);
      },
    });

    const result = streamText({
      model: failOnInterruptedStream(base),
      prompt: "Recommend a lens",
      onError: ({ error }) => errors.push(error),
    });
    await result.consumeStream();

    expect(calls).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(InterruptedStreamError);
    expect(await result.totalUsage).toMatchObject({ inputTokens: 10, outputTokens: 5 });
  });

  it("emits InterruptedStreamError when a stream with output hits EOF without a finish chunk", async () => {
    const errors: unknown[] = [];
    const base = new MockLanguageModelV4({
      doStream: async () =>
        streamChunks([
          { type: "reasoning-start", id: "reasoning-0" },
          { type: "reasoning-delta", id: "reasoning-0", delta: "Cut off without finish" },
        ]),
    });

    const result = streamText({
      model: failOnInterruptedStream(base),
      prompt: "Recommend a lens",
      onError: ({ error }) => errors.push(error),
    });
    await result.consumeStream();

    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(InterruptedStreamError);
  });

  it("does not emit a second error when an error chunk precedes an interrupted finish", async () => {
    const errors: unknown[] = [];
    const base = new MockLanguageModelV4({
      doStream: async () =>
        streamChunks([
          { type: "error", error: new Error("upstream 500") },
          { type: "finish", finishReason: { unified: "interrupted", raw: undefined }, usage },
        ]),
    });

    const result = streamText({
      model: failOnInterruptedStream(base),
      prompt: "Recommend a lens",
      onError: ({ error }) => errors.push(error),
    });
    await result.consumeStream();

    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toBeInstanceOf(InterruptedStreamError);
  });

  it("does not turn a user abort into an InterruptedStreamError", async () => {
    const controller = new AbortController();
    const errors: unknown[] = [];
    const base = new MockLanguageModelV4({
      doStream: async () => {
        controller.abort();
        return streamChunks([
          { type: "reasoning-start", id: "reasoning-0" },
          { type: "finish", finishReason: { unified: "interrupted", raw: undefined }, usage },
        ]);
      },
    });

    const result = streamText({
      model: failOnInterruptedStream(base),
      prompt: "Recommend a lens",
      abortSignal: controller.signal,
      onError: ({ error }) => errors.push(error),
    });
    await result.consumeStream();

    expect(errors).toHaveLength(0);
  });

  it("ignores bare structural chunks without content on EOF so the SDK handles empty streams", async () => {
    const errors: unknown[] = [];
    const base = new MockLanguageModelV4({
      doStream: async () =>
        streamChunks([
          { type: "text-start", id: "txt-0" },
        ]),
    });

    const result = streamText({
      model: failOnInterruptedStream(base),
      prompt: "Recommend a lens",
      onError: ({ error }) => errors.push(error),
    });
    await result.consumeStream();

    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toBeInstanceOf(InterruptedStreamError);
  });
});
