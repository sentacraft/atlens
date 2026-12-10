// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RevisitPrompt from "../RevisitPrompt";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
const openSupport = vi.hoisted(() => vi.fn());
vi.mock("@/context/SupportDialogProvider", () => ({ useSupportDialog: () => openSupport }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/analytics", () => ({ track }));
const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => route.pathname }));

const auth = vi.hoisted(() => ({ account: undefined as { id: string } | undefined }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: auth.account ? { user: auth.account } : null, isPending: false }) },
  accountUser: () => auth.account,
}));

const settings = vi.hoisted(() => ({ respondedAt: null as number | null, patch: vi.fn() }));
vi.mock("@/lib/me/settings-client", () => ({
  userSettingsQuery: (userId: string) => ({
    queryKey: ["me", "settings", userId],
    queryFn: async () => ({ defaultMount: "X", locale: null, supportPromptRespondedAt: settings.respondedAt }),
  }),
  patchUserSettings: settings.patch,
}));

const DAY = 86_400_000;

function memoryStorage(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    data,
  };
}

/** One earlier visit day, so today's makes the second. */
function returningVisitor(extra: Record<string, string> = {}) {
  const today = new Date();
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return memoryStorage({ atlens_visit_days: JSON.stringify([midnight - DAY]), ...extra });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function renderPrompt() {
  const client = new QueryClient();
  const tree = () => (
    <QueryClientProvider client={client}>
      <RevisitPrompt />
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    async visit(pathname: string) {
      route.pathname = pathname;
      view.rerender(tree());
      await advance(0);
    },
  };
}

const card = (title: "revisitTitle" | "deepBrowseTitle" = "revisitTitle") => screen.queryByRole("heading", { name: title });

beforeEach(() => {
  vi.useFakeTimers();
  route.pathname = "/";
  auth.account = undefined;
  settings.respondedAt = null;
  settings.patch.mockReset().mockImplementation(async () => ({ defaultMount: "X", locale: null, supportPromptRespondedAt: Date.now() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("sessionStorage", memoryStorage());
});

afterEach(() => {
  cleanup();
  openSupport.mockClear();
  track.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RevisitPrompt on a returning visit", () => {
  it("shows a guest on their second visit day, and records it", async () => {
    vi.stubGlobal("localStorage", returningVisitor());
    renderPrompt();
    await advance(5000);

    expect(card()).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_prompt", { prompt: "revisit", action: "shown" });
  });

  it("stays hidden on a first visit", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    renderPrompt();
    await advance(20_000);

    expect(card()).toBeNull();
  });

  it.each([
    ["a prompt was shown within a day", "atlens_support_last_shown_at", DAY / 2],
    ["one was dismissed within 14 days", "atlens_support_last_dismissed_at", 13 * DAY],
    ["support was opened from one within 60 days", "atlens_support_last_opened_at", 59 * DAY],
  ])("stays hidden when %s", async (_case, key, age) => {
    vi.stubGlobal("localStorage", returningVisitor({ [key]: String(Date.now() - age) }));
    renderPrompt();
    await advance(5000);

    expect(card()).toBeNull();
  });

  it("opens support from its button", async () => {
    vi.stubGlobal("localStorage", returningVisitor());
    renderPrompt();
    await advance(5000);

    fireEvent.click(screen.getByRole("button", { name: "revisitSupport" }));

    expect(openSupport).toHaveBeenCalledWith("revisit");
    expect(card()).toBeNull();
  });
});

describe("RevisitPrompt while browsing", () => {
  it("shows after three different lens pages", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const page = renderPrompt();

    await page.visit("/lenses/x/a");
    await page.visit("/lenses/x/b");
    await advance(2000);
    expect(card("deepBrowseTitle")).toBeNull();

    await page.visit("/lenses/x/c");
    await advance(1500);

    expect(card("deepBrowseTitle")).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_prompt", { prompt: "deep_browse", action: "shown" });
  });

  it("shows after 15 seconds on a comparison", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    route.pathname = "/lenses/x/compare";
    renderPrompt();

    await advance(14_000);
    expect(card("deepBrowseTitle")).toBeNull();
    await advance(1000);

    expect(card("deepBrowseTitle")).toBeInTheDocument();
  });

  it("does not show to a visitor who left the comparison sooner", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    route.pathname = "/lenses/x/compare";
    const page = renderPrompt();

    await advance(10_000);
    await page.visit("/about");
    await advance(10_000);

    expect(card("deepBrowseTitle")).toBeNull();
  });
});

describe("RevisitPrompt for an account", () => {
  beforeEach(() => {
    auth.account = { id: "u1" };
  });

  it("stays hidden for one that finished it on another device within 60 days", async () => {
    const storage = returningVisitor();
    vi.stubGlobal("localStorage", storage);
    settings.respondedAt = Date.now() - 30 * DAY;
    renderPrompt();
    await advance(5000);

    expect(card()).toBeNull();
    expect(storage.data.get("atlens_support_revisit_done")).toBe(String(settings.respondedAt));
    expect(settings.patch).not.toHaveBeenCalled();
  });

  it("asks again once 60 days have passed", async () => {
    vi.stubGlobal("localStorage", returningVisitor());
    settings.respondedAt = Date.now() - 61 * DAY;
    renderPrompt();
    await advance(5000);

    expect(card()).toBeInTheDocument();
  });

  it("records on the account when a signed-in visitor closes it", async () => {
    vi.stubGlobal("localStorage", returningVisitor());
    renderPrompt();
    await advance(5000);

    fireEvent.click(screen.getByRole("button", { name: "revisitLater" }));

    expect(settings.patch).toHaveBeenCalledWith({ supportPromptResponded: true });
  });

  it("carries a close from before sign-in over to the account", async () => {
    vi.stubGlobal("localStorage", returningVisitor({ atlens_support_revisit_done: "1" }));
    renderPrompt();
    await advance(5000);

    expect(settings.patch).toHaveBeenCalledWith({ supportPromptResponded: true });
    expect(card()).toBeNull();
  });
});
