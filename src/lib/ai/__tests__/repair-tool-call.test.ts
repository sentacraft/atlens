import { describe, expect, it } from "vitest";
import {
  InvalidToolInputError,
  JSONParseError,
  NoSuchToolError,
  TypeValidationError,
} from "ai";
import { repairMalformedToolCall } from "../repair-tool-call";

function makeToolCall(input: string) {
  return {
    type: "tool-call" as const,
    toolCallId: "call_1",
    toolName: "recommendLenses",
    input,
  };
}

function makeJsonParseFailure(input: string) {
  return new InvalidToolInputError({
    toolName: "recommendLenses",
    toolInput: input,
    cause: new JSONParseError({ text: input, cause: new SyntaxError("Unexpected token") }),
  });
}

describe("repairMalformedToolCall", () => {
  it("repairs unescaped ASCII double quotes inside Chinese reason strings", async () => {
    const broken =
      '{"intro":"挑了三支轻便镜头。","picks":[{"ref":"xc13","reason":"125g 的电动变焦，是"一支镜头走天下"里最轻的方案。"}]}';

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(broken),
      error: makeJsonParseFailure(broken),
    });

    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired!.input)).toEqual({
      intro: "挑了三支轻便镜头。",
      picks: [{ ref: "xc13", reason: '125g 的电动变焦，是"一支镜头走天下"里最轻的方案。' }],
    });
  });

  it("repairs unescaped ASCII double quotes inside English strings", async () => {
    const broken =
      '{"intro":"Three light options.","picks":[{"ref":"xc13","reason":"Lightest "one-lens" travel zoom at 125g."}]}';

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(broken),
      error: makeJsonParseFailure(broken),
    });

    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired!.input)).toEqual({
      intro: "Three light options.",
      picks: [{ ref: "xc13", reason: 'Lightest "one-lens" travel zoom at 125g.' }],
    });
  });

  it("repairs trailing commas and missing closing braces", async () => {
    const broken = '{"intro":"Top picks","picks":[{"ref":"xf27","reason":"84g pancake",},]';

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(broken),
      error: makeJsonParseFailure(broken),
    });

    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired!.input)).toEqual({
      intro: "Top picks",
      picks: [{ ref: "xf27", reason: "84g pancake" }],
    });
  });

  it("returns null for schema validation failures on already-valid JSON", async () => {
    const validJson = '{"intro":"Missing picks"}';
    const error = new InvalidToolInputError({
      toolName: "recommendLenses",
      toolInput: validJson,
      cause: new TypeValidationError({ value: { intro: "Missing picks" }, cause: new Error("picks required") }),
    });

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(validJson),
      error,
    });

    expect(repaired).toBeNull();
  });

  it("returns null for unknown tool errors", async () => {
    const input = '{"foo":1}';
    const error = new NoSuchToolError({
      toolName: "unknownTool",
      availableTools: ["recommendLenses"],
    });

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(input),
      error,
    });

    expect(repaired).toBeNull();
  });

  it("returns null instead of throwing when jsonrepair cannot recover the input", async () => {
    const ambiguous = '{"reason":"Lightest "one-lens", 125g"}';

    const repaired = await repairMalformedToolCall({
      toolCall: makeToolCall(ambiguous),
      error: makeJsonParseFailure(ambiguous),
    });

    expect(repaired).toBeNull();
  });
});
