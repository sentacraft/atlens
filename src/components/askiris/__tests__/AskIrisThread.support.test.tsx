// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AskIrisUIMessage } from "@/lib/askiris/message-metadata";
import AskIrisThread from "../AskIrisThread";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/iris/Iris", () => ({ default: () => null }));
vi.mock("@/components/askiris/Markdown", () => ({ default: ({ children }: { children: string }) => <p>{children}</p> }));
vi.mock("@/components/askiris/ResponseFeedback", () => ({ default: () => null }));
const openSupport = vi.hoisted(() => vi.fn());
vi.mock("@/context/SupportDialogProvider", () => ({ useSupportDialog: () => openSupport }));
vi.mock("@/lib/analytics/analytics", () => ({ track: vi.fn() }));

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  });
});

afterEach(() => {
  cleanup();
  openSupport.mockClear();
  vi.unstubAllGlobals();
});

function turns(count: number): AskIrisUIMessage[] {
  return Array.from({ length: count }, (_, i): AskIrisUIMessage[] => [
    { id: `u${i}`, role: "user", parts: [{ type: "text", text: `question ${i}` }] },
    { id: `a${i}`, role: "assistant", metadata: { traceId: "t", turnId: `turn-${i}` }, parts: [{ type: "text", text: `answer ${i}` }] },
  ]).flat();
}

const card = () => screen.queryByText("irisTurnsBody");
const follows = (earlier: Node, later: Node) => Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the support card in a conversation", () => {
  it("waits for a second finished answer, then follows the newest one", () => {
    const { rerender } = render(<AskIrisThread messages={turns(1)} />);
    expect(card()).toBeNull();

    rerender(<AskIrisThread messages={turns(2)} turnStatus="busy" />);
    expect(card()).toBeNull();

    rerender(<AskIrisThread messages={turns(2)} />);
    expect(follows(screen.getByText("answer 1"), card()!)).toBe(true);

    rerender(<AskIrisThread messages={turns(3)} />);
    expect(follows(screen.getByText("answer 2"), card()!)).toBe(true);
  });

  it.each([
    ["close", 0],
    ["revisitSupport", 1],
  ])("goes away after its %s button", (name, opens) => {
    render(<AskIrisThread messages={turns(2)} />);

    fireEvent.click(screen.getByRole("button", { name }));

    expect(card()).toBeNull();
    expect(openSupport).toHaveBeenCalledTimes(opens);
  });
});
