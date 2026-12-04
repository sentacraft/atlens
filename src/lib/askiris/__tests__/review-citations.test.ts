import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { parseChatLink } from "@/lib/askiris/inline-links";
import { messageCitations, publishedMonth, sourceHref } from "@/lib/askiris/review-citations";

const source = (id: string, url = `https://example.com/${id}`) => ({ id, url, site: `Site ${id}`, lang: "en", kind: "measured" as const });

function reviews(id: string, lenses: { sources: ReturnType<typeof source>[] }[]): UIMessage["parts"][number] {
  return { type: "tool-lensReviews", toolCallId: id, state: "output-available", input: {}, output: { lenses, note: "" } } as never;
}

const text = (value: string) => ({ type: "text" as const, text: value });

describe("source links", () => {
  it("parse an opaque source ref and nothing else", () => {
    expect(parseChatLink("source:k3x9q")).toEqual({ kind: "source", key: "k3x9q" });
    expect(parseChatLink("source:vu3cw/et")).toBeNull();
    expect(parseChatLink("source:")).toBeNull();
  });
});

describe("messageCitations", () => {
  it("numbers cited sources by first citation and leaves out fetched ones it never cites", () => {
    const message: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        reviews("c1", [{ sources: [source("fv"), source("mb"), source("et")] }]),
        text("Sharp [Site et](source:et) and smooth [Site fv](source:fv), again [x](source:et)."),
      ],
    };
    const { list, byKey } = messageCitations([message], 0);
    expect(list.map((entry) => [entry.number, entry.key])).toEqual([
      [1, "et"],
      [2, "fv"],
    ]);
    expect(byKey.get("fv")?.source.site).toBe("Site fv");
  });

  it("resolves a citation against reviews fetched in an earlier turn, and drops one that resolves nowhere", () => {
    const earlier: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [reviews("c1", [{ sources: [source("ol")] }]), text("Slow AF.")],
    };
    const later: UIMessage = {
      id: "a2",
      role: "assistant",
      parts: [text("As before [OL](source:ol), and [made up](source:zz).")],
    };
    const { list } = messageCitations([earlier, { id: "u2", role: "user", parts: [text("and?")] }, later], 2);
    expect(list.map((entry) => entry.key)).toEqual(["ol"]);
  });

  it("numbers each reply on its own, so a source cited twice may carry two numbers", () => {
    const first: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        reviews("c1", [{ sources: [source("aa"), source("bb"), source("cc")] }]),
        text("One [^](source:aa) two [^](source:bb) three [^](source:cc)."),
      ],
    };
    const ask: UIMessage = { id: "u2", role: "user", parts: [text("more?")] };
    const second: UIMessage = {
      id: "a2",
      role: "assistant",
      parts: [reviews("c2", [{ sources: [source("dd")] }]), text("Again [^](source:cc), new [^](source:dd).")],
    };
    const messages = [first, ask, second];
    expect(messageCitations(messages, 0).byKey.get("cc")?.number).toBe(3);
    expect(messageCitations(messages, 2).list.map((entry) => [entry.number, entry.key])).toEqual([
      [1, "cc"],
      [2, "dd"],
    ]);
  });

  it("lists nothing for a reply that fetched reviews but cites none", () => {
    const message: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [reviews("c1", [{ sources: [source("aa")] }]), text("Only the specs, then.")],
    };
    expect(messageCitations([message], 0).list).toEqual([]);
  });

  it("numbers citations inside recommendLenses intro ahead of later text parts", () => {
    const rec: UIMessage["parts"][number] = {
      type: "tool-recommendLenses",
      toolCallId: "c2",
      state: "output-available",
      input: { intro: "", picks: [] },
      output: { intro: "Lead pick noted here[^](source:aa).", recommendations: [] },
    } as never;
    const message: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        reviews("c1", [{ sources: [source("aa"), source("bb")] }]),
        rec,
        text("Follow-up note[^](source:bb)."),
      ],
    };
    expect(messageCitations([message], 0).list.map((entry) => [entry.number, entry.key])).toEqual([
      [1, "aa"],
      [2, "bb"],
    ]);
  });
});

describe("citations in a tool's lead", () => {
  const lead = (type: string, state: string, input: unknown, output?: unknown) =>
    ({ type, toolCallId: "c2", state, input, output }) as never;
  const numbered = (part: UIMessage["parts"][number]) => {
    const message: UIMessage = { id: "a1", role: "assistant", parts: [reviews("c1", [{ sources: [source("aa")] }]), part] };
    return messageCitations([message], 0).list.map((entry) => entry.key);
  };

  it.each([
    ["a streaming recommendation", lead("tool-recommendLenses", "input-streaming", { intro: "Noted[^](source:aa)." })],
    ["a question card", lead("tool-askChoices", "input-available", { intro: "Noted[^](source:aa)." })],
    ["a stored table caption", lead("tool-listLenses", "output-available", {}, { caption: "Noted[^](source:aa)." })],
  ])("numbers those of %s", (_name, part) => {
    expect(numbered(part)).toEqual(["aa"]);
  });

  it("numbers nothing for a failed call, whose lead is not shown", () => {
    expect(numbered(lead("tool-recommendLenses", "output-error", { intro: "Noted[^](source:aa)." }))).toEqual([]);
  });
});

describe("sourceHref", () => {
  it("keeps http(s) links and refuses any other scheme", () => {
    expect(sourceHref(source("a"))).toBe("https://example.com/a");
    expect(sourceHref(source("b", "javascript:alert(1)"))).toBeUndefined();
    expect(sourceHref(source("c", "not a url"))).toBeUndefined();
  });
});

describe("publishedMonth", () => {
  it("reads a year-month or a full date as that month, and nothing else", () => {
    expect(publishedMonth("2021-05")).toEqual(new Date("2021-05-01T00:00:00Z"));
    expect(publishedMonth("2024-11-03")).toEqual(new Date("2024-11-01T00:00:00Z"));
    expect(publishedMonth("2021")).toBeUndefined();
    expect(publishedMonth("May 2021")).toBeUndefined();
  });
});
