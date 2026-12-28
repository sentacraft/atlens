import { describe, expect, it } from "vitest";
import type { LanguageModelUsage, UIMessage } from "ai";
import { AskIrisTraceCollector, traceMessageContext } from "../trace-capture";

function usage(overrides: Partial<LanguageModelUsage> = {}): LanguageModelUsage {
  return {
    inputTokens: undefined,
    inputTokenDetails: {
      noCacheTokens: undefined,
      cacheReadTokens: undefined,
      cacheWriteTokens: undefined,
    },
    outputTokens: undefined,
    outputTokenDetails: {
      textTokens: undefined,
      reasoningTokens: undefined,
    },
    totalTokens: undefined,
    ...overrides,
  };
}

describe("traceMessageContext", () => {
  it("uses the latest user message as the stable turn and keeps context ids in order", () => {
    const messages: UIMessage[] = [
      { id: "user-1", role: "user", parts: [{ type: "text", text: "First" }] },
      { id: "assistant-1", role: "assistant", parts: [{ type: "text", text: "Answer" }] },
      { id: "user-2", role: "user", parts: [{ type: "text", text: "Follow-up" }] },
    ];

    expect(traceMessageContext(messages)).toEqual({
      userMessage: messages[2],
      turnId: "user-2",
      contextMessageIds: ["user-1", "assistant-1", "user-2"],
    });
  });

  it("does not invent a turn id when no user message exists", () => {
    expect(
      traceMessageContext([
        { id: "assistant-1", role: "assistant", parts: [{ type: "text", text: "Answer" }] },
      ]),
    ).toBeUndefined();
  });
});

describe("AskIrisTraceCollector", () => {
  it("combines generation metrics with the final UI message", () => {
    let now = 1_100;
    const collector = new AskIrisTraceCollector(1_000, () => now);
    collector.recordChunk({ type: "start" });
    now = 1_250;
    collector.recordChunk({ type: "text-delta" });
    collector.recordGenerationEnd({
      usage: usage({
        inputTokens: 220,
        inputTokenDetails: {
          noCacheTokens: 40,
          cacheReadTokens: 180,
          cacheWriteTokens: undefined,
        },
        outputTokens: 30,
        outputTokenDetails: { textTokens: 25, reasoningTokens: 5 },
        totalTokens: 250,
      }),
      stepNumber: 1,
      finishReason: "stop",
      steps: [{ usage: usage({ inputTokens: 140 }) }, { usage: usage({ inputTokens: 80 }) }],
    });
    const responseMessage = {
      id: "assistant-1",
      role: "assistant",
      parts: [
        { type: "text", text: "Checking" },
        {
          type: "tool-findLenses",
          toolCallId: "call-1",
          state: "output-available",
          input: {},
          output: [],
        },
        {
          type: "dynamic-tool",
          toolName: "compare",
          toolCallId: "call-2",
          state: "output-available",
          input: {},
          output: {},
        },
      ],
    } as UIMessage;

    expect(
      collector.finalizeStream({ responseMessage, isAborted: false, finishReason: "stop" }),
    ).toEqual({
      status: "completed",
      responseMessage,
      finishReason: "stop",
      errorCode: undefined,
      inputTokens: 220,
      outputTokens: 30,
      cacheReadTokens: 180,
      reasoningTokens: 5,
      totalTokens: 250,
      stepCount: 2,
      maxContextTokens: 140,
      toolCallCount: 2,
      firstOutputMs: 250,
    });
  });

  it("keeps completed-step usage when a stream is aborted", () => {
    const collector = new AskIrisTraceCollector(1_000);
    collector.recordStep({
      usage: usage({ inputTokens: 100, outputTokens: 10, totalTokens: 110 }),
      stepNumber: 0,
      finishReason: "tool-calls",
      content: [],
    });
    collector.recordStep({
      usage: usage({ inputTokens: 120, outputTokens: 20, totalTokens: 140 }),
      stepNumber: 1,
      finishReason: "stop",
      content: [],
    });
    collector.recordAbort();

    expect(
      collector.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
      }),
    ).toMatchObject({
      status: "aborted",
      inputTokens: 220,
      outputTokens: 30,
      totalTokens: 250,
      stepCount: 2,
      maxContextTokens: 120,
    });
  });

  it("keeps the maximum tracked context when generation ends without step details", () => {
    const collector = new AskIrisTraceCollector(1_000);
    collector.recordStep({ usage: usage({ inputTokens: 120 }), stepNumber: 0, finishReason: "tool-calls", content: [] });
    collector.recordStep({ usage: usage({ inputTokens: 100 }), stepNumber: 1, finishReason: "stop", content: [] });

    expect(collector.recordGenerationEnd({
      usage: usage({ inputTokens: 220 }),
      stepNumber: 1,
      finishReason: "stop",
    })).toMatchObject({ inputTokens: 220, maxContextTokens: 120, stepCount: 2 });
  });

  // A client disconnect cancels the stream before streamText's abort part arrives, so
  // isAborted stays false; the SDK reports it as isCancelled instead (vercel/ai#21218).
  it("records a client disconnect as aborted", () => {
    const collector = new AskIrisTraceCollector(1_000);

    expect(
      collector.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
        isCancelled: true,
        finishReason: "tool-calls",
      }),
    ).toMatchObject({ status: "aborted" });
  });

  it("keeps the real tool errors that the UI stream masks", () => {
    const collector = new AskIrisTraceCollector(1_000);
    collector.recordStep({
      usage: usage(),
      stepNumber: 0,
      finishReason: "tool-calls",
      content: [
        { type: "text" },
        {
          type: "tool-error",
          toolName: "recommendLenses",
          error: new Error('Unknown lens ref "fujifilm-xf-23mm-f2-r-wr".'),
        },
        { type: "tool-result", toolName: "queryLenses" },
      ],
    });
    collector.recordStep({
      usage: usage(),
      stepNumber: 1,
      finishReason: "tool-calls",
      content: [
        { type: "tool-error", toolName: "lensDetails", error: "x".repeat(1_000) },
      ],
    });

    const completion = collector.finalizeStream({
      responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
      isAborted: false,
      finishReason: "stop",
    });

    expect(completion?.toolErrors).toEqual([
      {
        step: 0,
        tool: "recommendLenses",
        error: 'Error: Unknown lens ref "fujifilm-xf-23mm-f2-r-wr".',
      },
      { step: 1, tool: "lensDetails", error: "x".repeat(300) },
    ]);
  });

  it("records no tool errors when every tool call succeeds", () => {
    const collector = new AskIrisTraceCollector(1_000);
    collector.recordStep({ usage: usage(), stepNumber: 0, finishReason: "stop", content: [] });

    expect(
      collector.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
      })?.toolErrors,
    ).toBeUndefined();
  });

  it("logs an error once and finalizes once", () => {
    const collector = new AskIrisTraceCollector(1_000);

    expect(collector.recordError()).toBe(true);
    expect(collector.recordError()).toBe(false);
    expect(
      collector.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "stream_failed",
    });
    expect(collector.finalizeError("another_error")).toBeUndefined();
  });

  it("marks an interrupted stream as stream_interrupted instead of completed", () => {
    const collector = new AskIrisTraceCollector(1_000);

    expect(
      collector.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
        finishReason: "interrupted",
      }),
    ).toMatchObject({
      status: "error",
      finishReason: "interrupted",
      errorCode: "stream_interrupted",
    });
  });

  it("keeps recorded interrupted metadata and lets user aborts win over interrupted", () => {
    const interrupted = new AskIrisTraceCollector(1_000);
    interrupted.recordError("stream_interrupted", "interrupted");
    expect(
      interrupted.finalizeStream({
        responseMessage: { id: "assistant-1", role: "assistant", parts: [] },
        isAborted: false,
      }),
    ).toMatchObject({
      status: "error",
      finishReason: "interrupted",
      errorCode: "stream_interrupted",
    });

    const aborted = new AskIrisTraceCollector(1_000);
    aborted.recordAbort();
    expect(
      aborted.finalizeStream({
        responseMessage: { id: "assistant-2", role: "assistant", parts: [] },
        isAborted: true,
        finishReason: "interrupted",
      }),
    ).toMatchObject({
      status: "aborted",
      finishReason: "interrupted",
      errorCode: undefined,
    });

    const lateAbort = new AskIrisTraceCollector(1_000);
    lateAbort.recordStep({
      usage: usage({ inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
      stepNumber: 0,
      finishReason: "tool-calls",
      content: [],
    });
    lateAbort.recordError("stream_interrupted", "interrupted", { inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    lateAbort.recordAbort();
    expect(
      lateAbort.finalizeStream({
        responseMessage: { id: "assistant-3", role: "assistant", parts: [] },
        isAborted: true,
        isCancelled: true,
      }),
    ).toMatchObject({
      status: "error",
      finishReason: "interrupted",
      errorCode: "stream_interrupted",
      stepCount: 2,
      inputTokens: 20,
      outputTokens: 10,
      totalTokens: 30,
    });
    const abortThenError = new AskIrisTraceCollector(1_000);
    abortThenError.recordAbort();
    expect(
      abortThenError.recordError("stream_interrupted", "interrupted", {
        inputTokens: 12,
        outputTokens: 4,
        totalTokens: 16,
      }),
    ).toBe(true);
    expect(abortThenError.recordError("stream_failed")).toBe(false);
    expect(
      abortThenError.finalizeStream({
        responseMessage: { id: "assistant-4", role: "assistant", parts: [] },
        isAborted: true,
      }),
    ).toMatchObject({
      status: "aborted",
      finishReason: "interrupted",
      errorCode: undefined,
      stepCount: 1,
      inputTokens: 12,
      outputTokens: 4,
      totalTokens: 16,
    });
  });
});
