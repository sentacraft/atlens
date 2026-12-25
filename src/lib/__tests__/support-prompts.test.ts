import { describe, expect, it } from "vitest";
import {
  accountSilencesPrompt,
  adoptAccountResponse,
  canShowProactivePrompt,
  claimPrompt,
  deepBrowseDue,
  finishFloatingPrompt,
  isComparePath,
  isSupportClaimed,
  lensDetailIdFromPath,
  markSupportClaimed,
  recordLensView,
  recordProactiveShown,
  recordSupportAction,
  recordVisit,
  revisitPromptDone,
  revisitPromptDue,
  type PromptStore,
} from "../support-prompts";

function memoryStore(entries: Record<string, string> = {}): PromptStore {
  const values = new Map(Object.entries(entries));
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
  };
}

const DAY = 86_400_000;
const START = new Date(2026, 9, 1, 12).getTime();

describe("returning-visit prompt", () => {
  it("is due on the second distinct day of visits", () => {
    const store = memoryStore();

    recordVisit(store, START);
    recordVisit(store, START + 60_000);
    expect(revisitPromptDue(store, START + 60_000)).toBe(false);

    recordVisit(store, START + 12 * DAY);
    expect(revisitPromptDue(store, START + 12 * DAY)).toBe(true);
  });

  it("does not count visits older than 30 days", () => {
    const store = memoryStore();

    recordVisit(store, START);
    recordVisit(store, START + 40 * DAY);

    expect(revisitPromptDue(store, START + 40 * DAY)).toBe(false);
  });
});

describe("quiet periods shared by the prompts that appear on their own", () => {
  it.each([
    ["one was shown", (store: PromptStore) => recordProactiveShown(store, START), 1],
    ["one was dismissed", (store: PromptStore) => recordSupportAction(store, "dismissed", START), 14],
    ["support was opened from one", (store: PromptStore) => recordSupportAction(store, "opened", START), 60],
    ["the floating card was closed", (store: PromptStore) => finishFloatingPrompt(store, "dismissed", START), 14],
    ["the floating card was followed", (store: PromptStore) => finishFloatingPrompt(store, "opened", START), 60],
  ])("lasts from when %s", (_case, act, days) => {
    const store = memoryStore();
    act(store);

    expect(canShowProactivePrompt(store, START + days * DAY - 1)).toBe(false);
    expect(canShowProactivePrompt(store, START + days * DAY)).toBe(true);
  });

  it("never ends for a browser that closed the card before it kept the time", () => {
    const store = memoryStore({ atlens_support_revisit_done: "1" });

    expect(canShowProactivePrompt(store, START)).toBe(false);
    expect(revisitPromptDone(store, START)).toBe(true);
  });

  it("permanently silences all prompts after a supporter leaves their name", () => {
    const store = memoryStore();
    markSupportClaimed(store);

    expect(isSupportClaimed(store)).toBe(true);
    expect(canShowProactivePrompt(store, START + 365 * DAY)).toBe(false);
    expect(revisitPromptDone(store, START + 365 * DAY)).toBe(true);
    expect(claimPrompt(store, "poster", START + 365 * DAY)).toBe(false);
    expect(claimPrompt(store, "iris_helpful", START + 365 * DAY)).toBe(false);
    expect(claimPrompt(store, "iris_turns", START + 365 * DAY)).toBe(false);
  });
});

describe("the account's response", () => {
  it("silences the floating card for 60 days", () => {
    expect(accountSilencesPrompt(null, START)).toBe(false);
    expect(accountSilencesPrompt(START, START + 60 * DAY - 1)).toBe(true);
    expect(accountSilencesPrompt(START, START + 60 * DAY)).toBe(false);
  });

  it("does not replace a later response this browser holds", () => {
    const store = memoryStore();
    finishFloatingPrompt(store, "dismissed", START);

    adoptAccountResponse(store, START - 90 * DAY);

    expect(revisitPromptDone(store, START)).toBe(true);
  });

  it("is told of a browser's response only while it is recent", () => {
    const store = memoryStore();
    finishFloatingPrompt(store, "dismissed", START);

    expect(revisitPromptDone(store, START + 13 * DAY)).toBe(true);
    expect(revisitPromptDone(store, START + 14 * DAY)).toBe(false);
  });
});

describe("deep browsing", () => {
  it.each([
    ["/lenses/x/fujifilm-xf-35", "fujifilm-xf-35"],
    ["/zh/lenses/gfx/fujifilm-gf-80", "fujifilm-gf-80"],
    ["/en/lenses/x/sigma-23", "sigma-23"],
    ["/lenses/x/browse", null],
    ["/lenses/x/compare", null],
    ["/lenses/x/collections", null],
    ["/lenses/x/charts", null],
    ["/lenses/x/brands/sigma", null],
    ["/about", null],
  ])("reads the lens of %s", (pathname, id) => {
    expect(lensDetailIdFromPath(pathname)).toBe(id);
  });

  it("knows a compare page", () => {
    expect(isComparePath("/lenses/x/compare")).toBe(true);
    expect(isComparePath("/zh/lenses/gfx/compare")).toBe(true);
    expect(isComparePath("/lenses/x/compare-guide")).toBe(false);
    expect(isComparePath("/lenses/x/browse")).toBe(false);
  });

  it("is due after three different lenses", () => {
    const session = memoryStore();

    recordLensView(session, "a");
    recordLensView(session, "b");
    expect(recordLensView(session, "a")).toBe(2);
    expect(deepBrowseDue(session)).toBe(false);

    expect(recordLensView(session, "c")).toBe(3);
    expect(deepBrowseDue(session)).toBe(true);
  });
});

describe("claimed prompts", () => {
  it.each([
    ["poster", 7],
    ["iris_turns", 14],
    ["iris_helpful", 7],
  ] as const)("lets %s through at most once every %i days", (prompt, days) => {
    const store = memoryStore();

    expect(claimPrompt(store, prompt, START)).toBe(true);
    expect(claimPrompt(store, prompt, START + days * DAY - 1)).toBe(false);
    expect(claimPrompt(store, prompt, START + days * DAY)).toBe(true);
  });

  it("lets only one prompt appear on its own in a day, apart from the answer to Helpful", () => {
    const store = memoryStore();
    claimPrompt(store, "poster", START);

    expect(claimPrompt(store, "iris_turns", START + DAY - 1)).toBe(false);
    expect(claimPrompt(store, "iris_helpful", START)).toBe(true);
    expect(claimPrompt(store, "iris_turns", START + DAY)).toBe(true);
  });
});

describe("unavailable storage", () => {
  it("shows no prompt when storage throws", () => {
    const store: PromptStore = {
      get: () => {
        throw new Error("blocked");
      },
      set: () => {
        throw new Error("blocked");
      },
    };

    recordVisit(store, START);
    recordVisit(store, START + DAY);
    for (const id of ["a", "b", "c"]) {
      recordLensView(store, id);
    }

    expect(revisitPromptDue(store, START + DAY)).toBe(false);
    expect(deepBrowseDue(store)).toBe(false);
    expect(canShowProactivePrompt(store, START)).toBe(false);
    expect(claimPrompt(store, "poster", START)).toBe(false);
    expect(claimPrompt(store, "iris_helpful", START)).toBe(false);
  });
});
