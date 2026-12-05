import { parsePartialJson } from "ai";
import { describe, expect, it } from "vitest";
import { completedPicks, LEAD_TOOLS, leadModelNote, leadOf, streamingSafeMarkdown } from "../presentation-lead";

const part = (name: string, state: string, fields: { input?: unknown; output?: unknown } = {}) =>
  ({ type: `tool-${name}`, toolCallId: "c", state, ...fields });

describe("leadOf", () => {
  it.each([...LEAD_TOOLS])("reads input.intro of %s, trimmed once the input is complete", (name) => {
    expect(leadOf(part(name, "input-available", { input: { intro: "  Lead.  " } }))).toBe("Lead.");
    expect(leadOf(part(name, "output-available", { input: { intro: "Lead. " }, output: {} }))).toBe("Lead.");
  });

  it("keeps the text untrimmed while the input streams, and ignores a blank one", () => {
    expect(leadOf(part("recommendLenses", "input-streaming", { input: { intro: "Half a " } }))).toBe("Half a ");
    expect(leadOf(part("recommendLenses", "input-streaming", { input: { intro: "  " } }))).toBeUndefined();
    expect(leadOf(part("recommendLenses", "input-streaming"))).toBeUndefined();
  });

  it("falls back to output.intro for stored cards", () => {
    const stored = part("recommendLenses", "output-available", { input: { intro: "", picks: [] }, output: { intro: "Stored." } });
    expect(leadOf(stored)).toBe("Stored.");
  });

  it("reads the caption of a stored table, and only of a table", () => {
    expect(leadOf(part("listLenses", "output-available", { input: { caption: "From input" }, output: {} }))).toBe("From input");
    expect(leadOf(part("listLenses", "output-available", { input: {}, output: { caption: "From output" } }))).toBe("From output");
    expect(leadOf(part("listLenses", "output-available", { input: {}, output: { caption: null } }))).toBeUndefined();
    expect(leadOf(part("showLensImages", "output-available", { input: { caption: "No" }, output: {} }))).toBeUndefined();
  });

  it.each(["queryLenses", "inspectLensImages", "askForGear", "prepareFeedback"])("ignores %s", (name) => {
    expect(leadOf(part(name, "output-available", { input: { intro: "No." }, output: { intro: "No." } }))).toBeUndefined();
  });

  it("drops the lead of a failed call", () => {
    expect(leadOf(part("recommendLenses", "output-error", { input: { intro: "Retried." } }))).toBeUndefined();
  });

  it("reads a dynamic tool part and ignores anything that is not a tool part", () => {
    expect(leadOf({ type: "dynamic-tool", toolName: "askChoices", state: "input-available", input: { intro: "Q." } })).toBe("Q.");
    expect(leadOf({ type: "text", text: "Hi" })).toBeUndefined();
    expect(leadOf(undefined)).toBeUndefined();
    expect(leadOf("tool-recommendLenses")).toBeUndefined();
  });
});

describe("leadModelNote", () => {
  it("quotes the intro ahead of the instruction, or leaves the instruction alone", () => {
    expect(leadModelNote("Lead.", "cards", "Go on.")).toBe('Intro shown above cards: "Lead."\nGo on.');
    expect(leadModelNote(undefined, "cards", "Go on.")).toBe("Go on.");
  });
});

describe("completedPicks", () => {
  it("holds back a ref that may still be arriving", () => {
    expect(completedPicks({ intro: "Half", picks: [{ ref: "ab" }] })).toEqual([]);
  });

  it("includes a pick once the reason key or the next pick begins", () => {
    expect(completedPicks({ picks: [{ ref: "abcde", reason: "" }] })).toEqual([{ ref: "abcde", reason: "" }]);
    expect(completedPicks({ picks: [{ ref: "abcde" }, { ref: "fg" }] })).toEqual([{ ref: "abcde", reason: "" }]);
    expect(completedPicks({ picks: [{ ref: "abcde", reason: "Sha" }, { ref: "fghij", reason: "Light." }] })).toEqual([
      { ref: "abcde", reason: "Sha" },
      { ref: "fghij", reason: "Light." },
    ]);
  });

  it("holds back a partial ref that follows its reason", () => {
    expect(completedPicks({ picks: [{ reason: "Sharp.", ref: "ab" }] })).toEqual([]);
  });

  it.each([undefined, null, "picks", {}, { picks: "x" }, { picks: [null, 3, {}, { ref: 7, reason: "r" }, { ref: "", reason: "r" }] }])(
    "reads malformed input %o as no picks",
    (input) => {
      expect(completedPicks(input)).toEqual([]);
    },
  );

  it("keeps the first of a repeated ref, in order", () => {
    const picks = [{ ref: "bbbbb", reason: "1" }, { ref: "aaaaa", reason: "2" }, { ref: "bbbbb", reason: "3" }];
    expect(completedPicks({ picks })).toEqual([{ ref: "bbbbb", reason: "1" }, { ref: "aaaaa", reason: "2" }]);
  });

  it("never yields a partial ref from any prefix of a streamed input", async () => {
    const json = JSON.stringify({ intro: "Lead.", picks: [{ ref: "abcde", reason: "One." }, { ref: "fghij", reason: "Two." }] });
    for (let end = 1; end <= json.length; end++) {
      const { value } = await parsePartialJson(json.slice(0, end));
      for (const { ref } of completedPicks(value)) {
        expect(["abcde", "fghij"]).toContain(ref);
      }
    }
  });
});

describe("streamingSafeMarkdown", () => {
  it.each([
    ["Try [Foo](lens:ab", "Try"],
    ["Try [Foo](", "Try"],
    ["Try [Foo", "Try"],
    ["Try [", "Try"],
    ["Sharp.[^](source:x", "Sharp."],
    ["Sharp.[^]", "Sharp."],
    ["Sharp.[^", "Sharp."],
    ["[Foo](lens:abc12) or [Bar](lens:", "[Foo](lens:abc12) or"],
    ["`code` then [Foo", "`code` then"],
  ])("cuts the half-typed link in %j", (text, shown) => {
    expect(streamingSafeMarkdown(text)).toBe(shown);
  });

  it.each([
    "Try [Foo](lens:abc12)",
    "Sharp.[^](source:abc)",
    "Use the [AF] switch",
    "Set it to [AF]",
    "Plain prose ",
    "```\narray[0",
    "~~~\n[open\nmore [x",
    "Type `a[i",
  ])("leaves %j as it is", (text) => {
    expect(streamingSafeMarkdown(text)).toBe(text);
  });
});
