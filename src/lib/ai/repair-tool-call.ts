import {
  InvalidToolInputError,
  JSONParseError,
  type NoSuchToolError,
  type ToolCallRepairFunction,
  type ToolSet,
} from "ai";
import { jsonrepair } from "jsonrepair";

type ToolCall = Parameters<ToolCallRepairFunction<ToolSet>>[0]["toolCall"];

/**
 * Deterministically repairs malformed tool-call JSON (e.g. unescaped ASCII quotes inside string
 * values) before the AI SDK marks the call invalid and emits `output-error` to the client.
 */
export async function repairMalformedToolCall({
  toolCall,
  error,
}: {
  toolCall: ToolCall;
  error: NoSuchToolError | InvalidToolInputError;
}): Promise<ToolCall | null> {
  if (!InvalidToolInputError.isInstance(error) || !JSONParseError.isInstance(error.cause)) {
    return null;
  }

  try {
    const repaired = jsonrepair(toolCall.input);
    if (!repaired || repaired === toolCall.input) {
      return null;
    }
    JSON.parse(repaired);
    return { ...toolCall, input: repaired };
  } catch {
    return null;
  }
}
