import { isToolUIPart, type LanguageModelUsage, type UIMessage } from "ai";
import type { AskIrisToolError, AskIrisTraceRecord } from "./trace-repository";

export interface AskIrisTraceMessageContext {
  userMessage: UIMessage;
  turnId: string;
  contextMessageIds: string[];
}

type AskIrisTraceUsage = Pick<
  AskIrisTraceRecord,
  "inputTokens" | "outputTokens" | "cacheReadTokens" | "reasoningTokens"
> & { totalTokens?: number };

export type AskIrisTurnMetrics = AskIrisTraceUsage & {
  stepCount: number;
  maxContextTokens: number;
};

interface GenerationSnapshot {
  usage: LanguageModelUsage;
  stepNumber: number;
  finishReason: string;
}

interface StepSnapshot extends GenerationSnapshot {
  content: ReadonlyArray<{ type: string; toolName?: string; error?: unknown }>;
}

const TOOL_ERROR_MAX_CHARS = 300;

export type AskIrisTraceCompletion = AskIrisTurnMetrics &
  Pick<
    AskIrisTraceRecord,
    | "status"
    | "finishReason"
    | "errorCode"
    | "toolCallCount"
    | "firstOutputMs"
    | "toolErrors"
  > & {
    responseMessage?: UIMessage;
  };

function addOptionalCounts(left: number | undefined, right: number | undefined) {
  return left === undefined && right === undefined ? undefined : (left ?? 0) + (right ?? 0);
}

function traceUsage(usage: LanguageModelUsage): AskIrisTraceUsage {
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: usage.inputTokenDetails.cacheReadTokens,
    reasoningTokens: usage.outputTokenDetails.reasoningTokens,
    totalTokens: usage.totalTokens,
  };
}

function addTraceUsage(
  accumulated: AskIrisTraceUsage,
  next: AskIrisTraceUsage,
): AskIrisTraceUsage {
  return {
    inputTokens: addOptionalCounts(accumulated.inputTokens, next.inputTokens),
    outputTokens: addOptionalCounts(accumulated.outputTokens, next.outputTokens),
    cacheReadTokens: addOptionalCounts(accumulated.cacheReadTokens, next.cacheReadTokens),
    reasoningTokens: addOptionalCounts(accumulated.reasoningTokens, next.reasoningTokens),
    totalTokens: addOptionalCounts(accumulated.totalTokens, next.totalTokens),
  };
}

function countTraceToolCalls(message: UIMessage | undefined): number {
  return message?.parts.filter(isToolUIPart).length ?? 0;
}

function describeToolError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, TOOL_ERROR_MAX_CHARS);
}

function isTraceOutputChunk(type: string): boolean {
  return (
    type === "text-delta" ||
    type === "reasoning-delta" ||
    type === "file" ||
    type === "reasoning-file" ||
    type === "tool-input-delta" ||
    type === "tool-call"
  );
}

export function traceMessageContext(
  messages: UIMessage[],
): AskIrisTraceMessageContext | undefined {
  const userMessage = messages.findLast(
    (message) => message.role === "user" && typeof message.id === "string" && message.id.length > 0,
  );
  if (!userMessage) {
    return undefined;
  }

  return {
    userMessage,
    turnId: userMessage.id,
    contextMessageIds: messages.flatMap((message) =>
      typeof message.id === "string" && message.id.length > 0 ? [message.id] : [],
    ),
  };
}

type TraceOutcome = { kind: "aborted" } | { kind: "error"; code: string };

function resolveStreamOutcome({
  recorded,
  isAborted,
  isCancelled,
  isInterrupted,
  finishReason,
}: {
  recorded: TraceOutcome | undefined;
  isAborted: boolean;
  isCancelled: boolean;
  isInterrupted: boolean;
  finishReason: string | undefined;
}): TraceOutcome | undefined {
  if (recorded) {
    return recorded;
  }
  if (isAborted || isCancelled) {
    return { kind: "aborted" };
  }
  if (isInterrupted) {
    return { kind: "error", code: "stream_interrupted" };
  }
  if (finishReason === "error") {
    return { kind: "error", code: "stream_failed" };
  }
  return undefined;
}

export class AskIrisTraceCollector {
  private usage: AskIrisTraceUsage = {};
  private stepCount = 0;
  private maxContextTokens = 0;
  private finishReason: string | undefined;
  private firstOutputMs: number | undefined;
  private toolErrors: AskIrisToolError[] = [];
  // First terminal event wins: an abort before an error stays `aborted`, while a late client
  // disconnect after an upstream error stays `error` so the route never persists a truncated reply.
  private outcome: TraceOutcome | undefined;
  private errorLogged = false;
  private pendingErrorUsage: AskIrisTraceUsage | undefined;
  private finalized = false;

  constructor(
    private readonly startedAt: number,
    private readonly now: () => number = Date.now,
  ) {}

  recordChunk(chunk: { type: string }) {
    if (this.firstOutputMs === undefined && isTraceOutputChunk(chunk.type)) {
      this.firstOutputMs = this.now() - this.startedAt;
    }
  }

  recordStep(step: StepSnapshot) {
    for (const part of step.content) {
      if (part.type === "tool-error") {
        this.toolErrors.push({
          step: step.stepNumber,
          tool: part.toolName ?? "unknown",
          error: describeToolError(part.error),
        });
      }
    }
    this.pendingErrorUsage = undefined;
    this.usage = addTraceUsage(this.usage, traceUsage(step.usage));
    this.stepCount = Math.max(this.stepCount, step.stepNumber + 1);
    this.maxContextTokens = Math.max(this.maxContextTokens, step.usage.inputTokens ?? 0);
    this.finishReason = step.finishReason;
  }

  recordGenerationEnd(result: GenerationSnapshot & { steps?: ReadonlyArray<Pick<StepSnapshot, "usage">> }) {
    this.pendingErrorUsage = undefined;
    this.usage = traceUsage(result.usage);
    this.stepCount = result.stepNumber + 1;
    for (const step of result.steps ?? []) {
      this.maxContextTokens = Math.max(this.maxContextTokens, step.usage.inputTokens ?? 0);
    }
    this.finishReason = result.finishReason;
    return this.turnMetrics;
  }

  private get turnMetrics(): AskIrisTurnMetrics {
    return { ...this.usage, stepCount: this.stepCount, maxContextTokens: this.maxContextTokens };
  }

  recordAbort() {
    this.outcome ??= { kind: "aborted" };
  }

  recordError(errorCode = "stream_failed", finishReason?: string, pendingUsage?: AskIrisTraceUsage): boolean {
    const firstError = !this.errorLogged;
    this.errorLogged = true;
    this.outcome ??= { kind: "error", code: errorCode };
    if (finishReason !== undefined) {
      this.finishReason = finishReason;
    }
    if (pendingUsage !== undefined) {
      this.pendingErrorUsage = pendingUsage;
    }
    return firstError;
  }

  finalizeStream(result: {
    responseMessage: UIMessage;
    isAborted: boolean;
    isCancelled?: true;
    finishReason?: string;
  }): AskIrisTraceCompletion | undefined {
    // If a client disconnects right after receiving our SSE error chunk, `finalizeStream` can run
    // before `recordStep` processes the trailing finish chunk; fold in any pending error usage.
    if (this.pendingErrorUsage) {
      this.usage = addTraceUsage(this.usage, this.pendingErrorUsage);
      this.stepCount += 1;
      this.maxContextTokens = Math.max(this.maxContextTokens, this.pendingErrorUsage.inputTokens ?? 0);
      this.pendingErrorUsage = undefined;
    }
    const isInterrupted =
      (this.outcome?.kind === "error" && this.outcome.code === "stream_interrupted") ||
      result.finishReason === "interrupted" ||
      this.finishReason === "interrupted";
    const finishReason = isInterrupted ? "interrupted" : (result.finishReason ?? this.finishReason);
    const outcome = resolveStreamOutcome({
      recorded: this.outcome,
      isAborted: result.isAborted,
      isCancelled: result.isCancelled === true,
      isInterrupted,
      finishReason,
    });
    return this.finalize({
      status: outcome?.kind ?? "completed",
      responseMessage: result.responseMessage,
      finishReason,
      errorCode: outcome?.kind === "error" ? outcome.code : undefined,
    });
  }

  finalizeError(errorCode: string): AskIrisTraceCompletion | undefined {
    return this.finalize({ status: "error", errorCode });
  }

  private finalize(
    completion: Pick<AskIrisTraceCompletion, "status" | "responseMessage" | "errorCode"> & {
      finishReason?: string;
    },
  ): AskIrisTraceCompletion | undefined {
    if (this.finalized) {
      return undefined;
    }
    this.finalized = true;

    return {
      ...completion,
      finishReason: completion.finishReason ?? this.finishReason,
      ...this.turnMetrics,
      toolCallCount: countTraceToolCalls(completion.responseMessage),
      firstOutputMs: this.firstOutputMs,
      toolErrors: this.toolErrors.length > 0 ? this.toolErrors : undefined,
    };
  }
}
