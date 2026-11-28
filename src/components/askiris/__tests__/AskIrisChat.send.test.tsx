// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureSession } from "@/lib/auth-client";
import { track } from "@/lib/analytics/analytics";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AskIrisChat, { type AskIrisShell } from "../AskIrisChat";
import { forgetConversation, rememberedConversationId } from "../live-chats";
import type { LensSummary } from "@/lib/lens/data";

vi.mock("next-intl", () => {
  const t = Object.assign((key: string) => key, {
    raw: (key: string) => (key.endsWith("Suggestions") ? [`${key}-1`] : []),
    rich: (key: string, values?: { retry: (text: string) => unknown }) => key === "errorRetry" ? values?.retry("Retry") : key,
    has: () => false,
  });
  return { useTranslations: () => t, useLocale: () => "en", useFormatter: () => ({ dateTime: (date: Date) => date.toISOString() }) };
});
const openIris = vi.hoisted(() => vi.fn());
vi.mock("@/context/IrisPanelProvider", () => ({ useIris: () => ({ openIris, closeIris: vi.fn(), irisShown: false }) }));
const openSignIn = vi.hoisted(() => vi.fn());
vi.mock("@/context/SignInDialogProvider", () => ({ useSignInDialog: () => openSignIn }));
vi.mock("@/context/SupportDialogProvider", () => ({ useSupportDialog: () => vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/i18n/navigation", () => ({ Link: (props: object) => <a {...props} /> }));
vi.mock("@/components/iris/Iris", () => ({ default: () => <div data-testid="iris" /> }));
vi.mock("@/components/askiris/useStarters", () => ({ useStarters: () => [{ text: "Starter question", pool: "terms" }] }));
vi.mock("@/hooks/useMountParam", () => ({ useEffectiveMount: () => "X" }));
vi.mock("@/lib/analytics/analytics", () => ({ track: vi.fn() }));
vi.mock("@/context/TestHookProvider", () => ({
  useTestHookOption: () => undefined,
}));

const auth = vi.hoisted(() => ({ order: [] as string[], account: undefined as { id: string } | undefined }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: auth.account ? { user: auth.account } : null, isPending: false }) },
  accountUser: () => auth.account,
  ensureSession: vi.fn(async () => {
    auth.order.push("ensureSession");
    return true;
  }),
}));

const emptyStream = () =>
  new Response('data: {"type":"start"}\n\ndata: {"type":"finish"}\n\ndata: [DONE]\n\n', {
    headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
  });

beforeEach(() => {
  forgetConversation(rememberedConversationId() ?? "");
  auth.order = [];
  auth.account = undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollTo = () => {};
});

// A reply that keeps streaming until the request is aborted.
function openStream(onAbort: () => void, signal?: AbortSignal | null) {
  signal?.addEventListener("abort", onAbort);
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"type":"start"}\n\n'));
      },
    }),
    { headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" } },
  );
}

const LENSES: LensSummary[] = [
  { id: "xf-56", brand: "fujifilm", series: "XF", model: "XF56mmF1.2 R WR", mount: "X", focalLengthMin: 56, focalLengthMax: 56, maxAperture: 1.2 },
];

function renderChat(shell: AskIrisShell = { variant: "page", entry: {}, starterSeed: 1 }) {
  const client = new QueryClient();
  const view = (next: AskIrisShell) => (
    <QueryClientProvider client={client}>
      <AskIrisChat shell={next} linkTargets={{ lenses: {}, collections: [], brands: [] }} lenses={LENSES} />
    </QueryClientProvider>
  );
  const result = render(view(shell));
  return { ...result, rerenderChat: (next: AskIrisShell) => result.rerender(view(next)) };
}

const expandedChange = vi.hoisted(() => vi.fn());
const panel = (pagePath: string, request: AskIrisShell & { variant: "panel" } extends { request: infer R } ? R : never = null) =>
  ({ variant: "panel", layout: "side", openCount: 1, pagePath, request, onClose: () => {}, expanded: false, onExpandedChange: expandedChange }) as const;

/** `stored` is the conversation list the server answers with. */
function captureChatBodies(stored: () => unknown[] = () => []) {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/api/chat")) {
        bodies.push(JSON.parse(String(init?.body)));
        return emptyStream();
      }
      if (String(input).endsWith("/api/askiris/conversations")) {
        return Response.json({ conversations: stored() });
      }
      return Response.json({});
    }),
  );
  return bodies;
}

function submit(container: HTMLElement, text: string) {
  const input = container.querySelector("form textarea")!;
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest("form")!);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("AskIrisChat send", () => {
  it.each(["myGear", "myFavorites"] as const)("continues %s once after sign-in without another user message", async (toolName) => {
    const reason = toolName === "myGear" ? "gear" : "favorites";
    const bodies: Record<string, unknown>[] = [];
    const stream = (parts: object[]) => new Response(parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join("") + "data: [DONE]\n\n", {
      headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
    });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (input, init) => {
      if (!String(input).includes("/api/chat")) {return Response.json({ conversations: [] });}
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1 ? stream([
        { type: "start", messageId: "sign-in-response" },
        { type: "start-step" },
        { type: "tool-input-available", toolCallId: "sign-in-call", toolName, input: {} },
        { type: "tool-approval-request", approvalId: "sign-in-approval", toolCallId: "sign-in-call" },
        { type: "finish-step" },
        { type: "finish", finishReason: "tool-calls" },
      ]) : stream([
        { type: "start", messageId: "gear-response" },
        { type: "start-step" },
        { type: "text-start", id: "answer" },
        { type: "text-delta", id: "answer", delta: "Your saved lens is XF 27mm F2.8 R WR." },
        { type: "text-end", id: "answer" },
        { type: "finish-step" },
        { type: "finish", finishReason: "stop" },
      ]);
    }));
    const shell = { variant: "page", entry: {}, starterSeed: 1 } as const;
    const { container, rerenderChat } = renderChat(shell);
    submit(container, "Which lenses do I own?");
    await screen.findByText(`leadIn.${reason}`);
    fireEvent.click(screen.getByRole("button", { name: "signIn" }));
    expect(openSignIn).toHaveBeenCalledWith(reason === "gear" ? "gear" : "iris_favorites", expect.objectContaining({ returnTo: expect.any(String) }));
    auth.account = { id: "account-1" };
    rerenderChat(shell);
    await screen.findByText("Your saved lens is XF 27mm F2.8 R WR.");
    rerenderChat(shell);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].message).toMatchObject({ role: "user", parts: [{ type: "text", text: "Which lenses do I own?" }] });
    expect(bodies[1].message).toMatchObject({ role: "assistant", parts: expect.arrayContaining([expect.objectContaining({ type: `tool-${toolName}`, state: "approval-responded", approval: { id: "sign-in-approval", approved: true } })]) });
    expect(bodies[1]).toMatchObject({ mount: "X", locale: "en" });
    expect(screen.queryByText(`leadIn.${reason}`)).toBeNull();
  });

  it.each([
    ["myGear", false], ["myGear", true], ["myFavorites", false], ["myFavorites", true],
  ] as const)("retries a failed %s continuation without discarding approval %s", async (toolName, approved) => {
    const reason = toolName === "myGear" ? "gear" : "favorites";
    const bodies: Record<string, unknown>[] = [];
    const stream = (parts: object[]) => new Response(parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join("") + "data: [DONE]\n\n", {
      headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
    });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (input, init) => {
      if (!String(input).includes("/api/chat")) {return Response.json({ conversations: [] });}
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 2) {throw new Error("Network unavailable");}
      return bodies.length === 1 ? stream([
        { type: "start", messageId: "retry-sign-in" },
        { type: "start-step" },
        { type: "tool-input-available", toolCallId: "retry-sign-call", toolName, input: {} },
        { type: "tool-approval-request", approvalId: "retry-sign-approval", toolCallId: "retry-sign-call" },
        { type: "finish-step" },
        { type: "finish", finishReason: "tool-calls" },
      ]) : stream([
        { type: "start", messageId: "retry-answer" },
        { type: "start-step" },
        { type: "text-start", id: "retry-text" },
        { type: "text-delta", id: "retry-text", delta: "Continued after retry." },
        { type: "text-end", id: "retry-text" },
        { type: "finish-step" },
        { type: "finish", finishReason: "stop" },
      ]);
    }));
    const shell = { variant: "page", entry: {}, starterSeed: 1 } as const;
    const { container, rerenderChat } = renderChat(shell);
    submit(container, "Which lenses do I own?");
    await screen.findByText(`leadIn.${reason}`);
    if (!approved) {
      fireEvent.click(screen.getByRole("button", { name: `notNow.${reason}` }));
    } else {
      auth.account = { id: "retry-account" };
      rerenderChat(shell);
    }
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await screen.findByText("Continued after retry.");
    expect(bodies).toHaveLength(3);
    expect(bodies[2].message).toMatchObject({ role: "assistant", parts: expect.arrayContaining([expect.objectContaining({
      type: `tool-${toolName}`, state: "approval-responded", approval: { id: "retry-sign-approval", approved },
    })]) });
    expect(bodies[2].message).toEqual(bodies[1].message);
    expect(screen.queryByText(`leadIn.${reason}`)).toBeNull();
  });

  it("signs a visitor in anonymously, then sends only the new message", async () => {
    let chatBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/api/chat")) {
          auth.order.push("chat");
          chatBody = JSON.parse(String(init?.body));
          return emptyStream();
        }
        return Response.json({});
      }),
    );

    const { container } = renderChat();
    submit(container, "Which lens?");

    await waitFor(() => expect(chatBody).toBeDefined());
    expect(auth.order).toEqual(["ensureSession", "chat"]);
    expect(chatBody).toMatchObject({
      message: { role: "user", parts: [{ type: "text", text: "Which lens?" }] },
      previousMessageId: null,
      mount: "X",
      locale: "en",
    });
    expect(chatBody).not.toHaveProperty("messages");
    expect(chatBody).not.toHaveProperty("conversationId");
    expect(chatBody?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("sends nothing when the anonymous sign-in fails", async () => {
    vi.mocked(ensureSession).mockResolvedValueOnce(false);
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderChat();
    submit(container, "Which lens?");

    await waitFor(() => expect(ensureSession).toHaveBeenCalled());
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/api/chat"))).toBe(false);
    expect((container.querySelector("form textarea") as HTMLTextAreaElement).value).toBe("Which lens?");
  });

  it("asks before a new chat stops a reply in progress", async () => {
    let aborted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).includes("/api/chat")
          ? openStream(() => (aborted = true), init?.signal)
          : Response.json({}),
      ),
    );

    const { container } = renderChat();
    submit(container, "Which lens?");
    await screen.findByRole("button", { name: "stop" });

    fireEvent.click(screen.getByRole("button", { name: "newChat" }));
    fireEvent.click(await screen.findByRole("button", { name: "switchWhileBusyCancel" }));
    expect(aborted).toBe(false);
    expect(screen.getByRole("button", { name: "stop" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "newChat" }));
    fireEvent.click(await screen.findByRole("button", { name: "switchWhileBusyConfirm" }));

    await waitFor(() => expect(aborted).toBe(true));
    await waitFor(() => expect(screen.queryByText("Which lens?")).toBeNull());
  });

  it("lists questions about the page first, and sends no page with any turn", async () => {
    const bodies = captureChatBodies();
    renderChat(panel("/en/lenses/x/xf-56"));

    expect(screen.getByRole("button", { name: "lensTradeoffs" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "lensUse" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).not.toHaveProperty("page");
    expect(track).toHaveBeenCalledWith("askiris_message", { method: "starter", pool: "page" });
  });

  it("records an example question with the pool it came from", async () => {
    const bodies = captureChatBodies();
    renderChat();

    fireEvent.click(screen.getByRole("button", { name: "Starter question" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(track).toHaveBeenCalledWith("askiris_message", { method: "starter", pool: "terms" });
  });

  it("keeps the panel's conversation on a plain reopen, and gives a question a new one that offers it back", async () => {
    auth.account = { id: "u1" };
    const STORED = "11111111-1111-4111-8111-111111111111";
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(STORED);
    const bodies = captureChatBodies(() => [{ id: STORED, title: "Which lens?", createdAt: 1, updatedAt: 1 }]);
    const { container, rerenderChat } = renderChat(panel("/en/lenses/x/browse"));
    submit(container, "Which lens?");
    await waitFor(() => expect(bodies).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("Which lens?")).toBeInTheDocument());

    rerenderChat(panel("/en/lenses/x/browse", { id: 1, kind: "open" }));
    expect(screen.getByText("Which lens?")).toBeInTheDocument();

    rerenderChat(panel("/en/lenses/x/browse", { id: 2, kind: "question", text: "And for video?" }));
    const resume = await screen.findByRole("button", { name: "resume" });
    expect(screen.queryByText("Which lens?")).toBeNull();
    expect(track).toHaveBeenCalledWith("askiris_new_conversation", { reason: "reopen" });
    await waitFor(() => expect(bodies).toHaveLength(2));
    fireEvent.click(resume);
    await waitFor(() => expect(screen.queryByRole("button", { name: "resume" })).toBeNull());
  });

  it("picks up the last conversation when the Ask Iris page opens again with nothing to hand in", async () => {
    auth.account = { id: "u1" };
    const STORED = "22222222-2222-4222-8222-222222222222";
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(STORED);
    const bodies = captureChatBodies(() => [{ id: STORED, title: "Which lens?", createdAt: 1, updatedAt: 1 }]);
    const first = renderChat();
    submit(first.container, "Which lens?");
    await waitFor(() => expect(bodies).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("Which lens?")).toBeInTheDocument());

    // Leaving the page unmounts it; coming back from the tab bar mounts a fresh one.
    first.unmount();
    const fetchChat = vi.mocked(fetch);
    const stored = { id: "m1", role: "user", parts: [{ type: "text", text: "Which lens?" }] };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith(`/api/askiris/conversations/${STORED}`)
          ? Response.json({ messages: [{ message: stored }] })
          : fetchChat(input, init),
      ),
    );
    window.history.replaceState(null, "", "/en/askiris");
    renderChat();

    expect(await screen.findByText("Which lens?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "resume" })).toBeNull();
  });

  it("offers nothing back for a conversation that was never stored", async () => {
    const bodies = captureChatBodies();
    const { container, rerenderChat } = renderChat(panel("/en/lenses/x/browse"));
    submit(container, "Which lens?");
    await waitFor(() => expect(bodies).toHaveLength(1));

    rerenderChat(panel("/en/lenses/x/browse", { id: 1, kind: "question", text: "And for video?" }));

    await waitFor(() => expect(screen.queryByText("Which lens?")).toBeNull());
    expect(screen.queryByRole("button", { name: "resume" })).toBeNull();
  });

  it("sends an entry's question in a new conversation", async () => {
    const bodies = captureChatBodies();
    const { container, rerenderChat } = renderChat(panel("/en/lenses/x/browse"));
    submit(container, "Which lens?");
    await waitFor(() => expect(bodies).toHaveLength(1));

    rerenderChat(panel("/en/lenses/x/xf-56", { id: 1, kind: "question", text: "What is it for?" }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ previousMessageId: null });
    expect(bodies[1]).not.toHaveProperty("page");
    expect(bodies[1].id).not.toBe(bodies[0].id);
  });

  it("keeps the top bar free of sign-in prompts, and asks a visitor without an account to sign in from History", () => {
    captureChatBodies();
    renderChat(panel("/en/lenses/x/xf-56"));
    expect(screen.queryByRole("button", { name: /signIn/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "history" }));
    const section = screen.getByRole("region", { name: "guestChatsKept" });
    fireEvent.click(within(section).getByRole("button", { name: "signIn" }));
    expect(openSignIn).toHaveBeenCalledWith("iris_history");
  });

  it("shows no sign-in prompt in History to an account", () => {
    captureChatBodies();
    auth.account = { id: "user-1" };
    try {
      renderChat(panel("/en/lenses/x/xf-56"));
      fireEvent.click(screen.getByRole("button", { name: "history" }));
      expect(screen.getByRole("heading", { name: "history" })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "guestChatsKept" })).toBeNull();
    } finally {
      auth.account = undefined;
    }
  });

  it("shows History inside the narrow panel without expanding it, and goes back to the chat", () => {
    captureChatBodies();
    renderChat(panel("/en/lenses/x/xf-56"));

    fireEvent.click(screen.getByRole("button", { name: "history" }));
    expect(expandedChange).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "history" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "fullScreen" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "backToChat" }));
    expect(screen.getByRole("button", { name: "fullScreen" })).toBeInTheDocument();
  });

  it("leaves out close and full screen in the phone sheet, which acts as a page", () => {
    captureChatBodies();
    renderChat({ ...panel("/en/lenses/x/xf-56"), layout: "sheet" });

    expect(screen.queryByRole("button", { name: "closePanel" })).toBeNull();
    expect(screen.queryByRole("button", { name: "fullScreen" })).toBeNull();
  });

  it("expands in place from the full-screen button, keeping the unsent input", () => {
    captureChatBodies();
    const { container, rerenderChat } = renderChat(panel("/en/lenses/x/xf-56"));
    fireEvent.change(container.querySelector("form textarea")!, { target: { value: "And the 50mm?" } });

    fireEvent.click(screen.getByRole("button", { name: "fullScreen" }));
    expect(expandedChange).toHaveBeenLastCalledWith(true);

    rerenderChat({ ...panel("/en/lenses/x/xf-56"), expanded: true });
    expect(container.querySelector("form textarea")).toHaveValue("And the 50mm?");
    fireEvent.click(screen.getByRole("button", { name: "exitFullScreen" }));
    expect(expandedChange).toHaveBeenLastCalledWith(false);
  });

  it("autofocuses the composer on desktop side panel but not on mobile sheet", () => {
    captureChatBodies();
    const { container, unmount } = renderChat(panel("/en/lenses/x/xf-56"));
    expect(container.querySelector("form textarea")).toHaveFocus();
    unmount();

    const sheet = renderChat({ ...panel("/en/lenses/x/xf-56"), layout: "sheet" });
    expect(sheet.container.querySelector("form textarea")).not.toHaveFocus();
  });

  it("shows a scroll-to-bottom button when scrolled above the bottom and smooth-scrolls on click", async () => {
    captureChatBodies();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;

    const { container } = renderChat();
    fireEvent.click(screen.getByRole("button", { name: "Starter question" }));

    await screen.findByRole("button", { name: "newChat" });
    const scroller = screen.getByText("Starter question").closest("div.overflow-y-auto")!;
    expect(screen.queryByRole("button", { name: "scrollToBottom" })).toBeNull();

    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(scroller, "scrollTop", { configurable: true, value: 0 });
    fireEvent.scroll(scroller);

    const button = await screen.findByRole("button", { name: "scrollToBottom" });
    scrollTo.mockClear();
    fireEvent.click(button);

    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    expect(container.querySelector("form textarea")).not.toBeNull();
  });

  it("updates scroll controls after returning from History without changing messages", async () => {
    captureChatBodies();
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: "Starter question" }));
    await screen.findByText("Starter question");
    await waitFor(() => expect(screen.getByRole("button", { name: "history" })).toBeEnabled());
    const original = screen.getByText("Starter question").closest("div.overflow-y-auto")!;

    fireEvent.click(screen.getByRole("button", { name: "history" }));
    fireEvent.click(screen.getByRole("button", { name: "backToChat" }));

    const scroller = screen.getByText("Starter question").closest("div.overflow-y-auto")!;
    expect(scroller).not.toBe(original);
    Object.defineProperties(scroller, {
      scrollHeight: { value: 1000 },
      clientHeight: { value: 400 },
      scrollTop: { value: 200, writable: true },
    });
    fireEvent.scroll(scroller);
    expect(screen.getByRole("button", { name: "scrollToBottom" })).toBeInTheDocument();
    scroller.scrollTop = 600;
    fireEvent.scroll(scroller);
    expect(screen.queryByRole("button", { name: "scrollToBottom" })).toBeNull();
  });
});
