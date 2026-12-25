// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import { askIrisChatDataQuery } from "@/lib/askiris/chat-data";

const chatState = vi.hoisted(() => ({
  mountedCount: 0,
  shouldThrow: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/lenses/x/browse",
}));
vi.mock("@/hooks/useCurrentPagePath", () => ({
  useCurrentPagePath: () => "/en/lenses/x/browse",
}));
vi.mock("@/components/askiris/AskIrisChat", () => ({
  default: () => {
    if (chatState.shouldThrow) {
      throw new Error("ChunkLoadError");
    }
    chatState.mountedCount += 1;
    return <div data-testid="ask-iris-chat">Chat ready</div>;
  },
}));

const { default: IrisPanel } = await import("../IrisPanel");

function createClient(withData = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (withData) {
    client.setQueryData(askIrisChatDataQuery("en").queryKey, {
      linkTargets: { lenses: {}, collections: [], brands: [] },
      lenses: [],
    });
  }
  return client;
}

function wrap(ui: ReactNode, client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  chatState.mountedCount = 0;
  chatState.shouldThrow = false;
  vi.restoreAllMocks();
});

describe("IrisPanel", () => {
  it("shows a skeleton with a working close button while chat data is loading", () => {
    const onClose = vi.fn();
    const client = createClient(false);
    render(
      wrap(
        <IrisPanel layout="side" shown request={{ id: 1, kind: "open" }} onClose={onClose} />,
        client,
      ),
    );

    expect(screen.getByRole("status", { name: en.AskIris.loadingConversation })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.AskIris.closePanel }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("recovers when retrying or reopening after a chat load error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    chatState.shouldThrow = true;
    const onClose = vi.fn();
    const client = createClient(true);
    const { rerender } = render(
      wrap(
        <IrisPanel layout="side" shown request={{ id: 1, kind: "open" }} onClose={onClose} />,
        client,
      ),
    );

    expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();

    chatState.shouldThrow = false;
    rerender(
      wrap(
        <IrisPanel layout="side" shown={false} request={{ id: 1, kind: "open" }} onClose={onClose} />,
        client,
      ),
    );
    rerender(
      wrap(
        <IrisPanel layout="side" shown request={{ id: 2, kind: "open" }} onClose={onClose} />,
        client,
      ),
    );

    expect(await screen.findByTestId("ask-iris-chat")).toBeInTheDocument();
  });

  it("does not mount AskIrisChat in the background if closed before data finishes loading", async () => {
    const client = createClient(false);
    const { rerender } = render(
      wrap(
        <IrisPanel layout="side" shown request={{ id: 1, kind: "question", text: "Which 35mm?" }} onClose={vi.fn()} />,
        client,
      ),
    );

    // User closes the panel while it is still loading.
    rerender(
      wrap(
        <IrisPanel layout="side" shown={false} request={{ id: 1, kind: "question", text: "Which 35mm?" }} onClose={vi.fn()} />,
        client,
      ),
    );

    // Chat data arrives later while panel is closed.
    act(() => {
      client.setQueryData(askIrisChatDataQuery("en").queryKey, {
        linkTargets: { lenses: {}, collections: [], brands: [] },
        lenses: [],
      });
    });

    expect(screen.queryByTestId("ask-iris-chat")).toBeNull();
    expect(chatState.mountedCount).toBe(0);
  });
});
