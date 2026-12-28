// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatLinkProvider } from "@/components/askiris/ChatLinkContext";
import { lensRef } from "@/lib/ai/lens-ref";
import { resolveLens } from "@/lib/ai/recall";
import type { ChatLinkTargets } from "@/lib/askiris/inline-links";
import type { AskIrisUIMessage } from "@/lib/askiris/message-metadata";
import { getLensesByMount } from "@/lib/lens/data";
import AskIrisThread from "../AskIrisThread";

vi.mock("next-intl", () => ({
  useTranslations: () => Object.assign((key: string) => key, { rich: (key: string) => key }),
  useFormatter: () => ({ dateTime: (date: Date) => date.toISOString() }),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/analytics/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/iris/Iris", () => ({ default: () => null }));
vi.mock("@/components/askiris/Markdown", () => ({ default: ({ children }: { children: string }) => <p>{children}</p> }));
vi.mock("@/components/askiris/ResponseFeedback", () => ({ default: () => null }));
vi.mock("@/components/lens/LensActions", () => ({ default: () => null }));

afterEach(cleanup);

const [first, second] = getLensesByMount("X", "en").slice(0, 2).map((lens) => resolveLens(lens, "en", (brand) => brand));
const targets = {
  lenses: Object.fromEntries([first, second].map((lens) => [lensRef(lens.id), { id: lens.id, mount: lens.mount, name: lens.name }])),
  collections: [],
  brands: [],
} as unknown as ChatLinkTargets;

function thread(part: Record<string, unknown>, busy: boolean) {
  const messages = [
    { id: "u", role: "user", parts: [{ type: "text", text: "Which?" }] },
    { id: "a", role: "assistant", parts: [{ toolCallId: "c", ...part }] },
  ] as unknown as AskIrisUIMessage[];
  return (
    <ChatLinkProvider targets={targets}>
      <AskIrisThread messages={messages} turnStatus={busy ? "busy" : "idle"} />
    </ChatLinkProvider>
  );
}

const cardOf = (name: string) => screen.getByRole("link", { name }).closest("div.group") as HTMLElement;

const streaming = (picks: unknown[]) => ({ type: "tool-recommendLenses", state: "input-streaming", input: { intro: "Two fit [Foo](lens:", picks } });
const complete = {
  type: "tool-recommendLenses",
  state: "output-available",
  input: { intro: "Two fit.", picks: [] },
  output: { intro: "Two fit.", recommendations: [{ ...first, reason: "Sharp." }, { ...second, reason: "Light." }] },
};

describe("a recommendation still streaming", () => {
  it("adds each card as its ref completes, then fills the same cards in place", () => {
    const { rerender } = render(thread(streaming([{ ref: lensRef(first.id).slice(0, 2) }]), true));
    expect(screen.getByText("Two fit")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();

    rerender(thread(streaming([{ ref: lensRef(first.id), reason: "Sha" }]), true));
    const card = cardOf(first.name);
    expect(card.className).toContain("animate-in");
    expect(screen.getByText("Sha")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: second.name })).toBeNull();

    rerender(thread(complete, true));
    expect(cardOf(first.name)).toBe(card);
    expect(screen.getByText("Sharp.")).toBeInTheDocument();
    expect(screen.getByText("Two fit.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: second.name })).toBeInTheDocument();
  });

  it("does not animate the cards of a stored reply", () => {
    render(thread(complete, false));
    expect(cardOf(first.name).className).not.toContain("animate-in");
  });
});

describe("failed and stopped lead tool calls", () => {
  it("shows neither its intro nor its body on output-error", () => {
    render(thread({ type: "tool-recommendLenses", state: "output-error", input: { intro: "Dropped.", picks: [{ ref: lensRef(first.id), reason: "r" }] }, errorText: "no" }, false));
    expect(screen.queryByText("Dropped.")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("hides unfinished calls from a stopped turn, except a pending choice card", () => {
    const { rerender } = render(thread(streaming([{ ref: lensRef(first.id), reason: "Sha" }]), false));
    expect(screen.queryByText("Two fit")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();

    rerender(thread({ type: "tool-askChoices", state: "input-available", input: { intro: "Pick one.", questions: [{ question: "Mount?", options: ["X", "G"] }] } }, false));
    expect(screen.getByText("Pick one.")).toBeInTheDocument();
  });
});

describe("tables, images and questions", () => {
  it.each(["listLenses", "showLensImages", "askChoices"])("shows the %s intro while the input streams", (name) => {
    render(thread({ type: `tool-${name}`, state: "input-streaming", input: { intro: "Here is the lead" } }, true));
    expect(screen.getByText("Here is the lead")).toBeInTheDocument();
  });

  it("shows a stored table's caption as its intro", () => {
    render(thread({ type: "tool-listLenses", state: "output-available", input: {}, output: { lenses: [first], columns: ["weight"], caption: "Old caption" } }, false));
    expect(screen.getByText("Old caption")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: first.name })).toBeInTheDocument();
  });
});
