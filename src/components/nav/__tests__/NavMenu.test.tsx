// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SignInDialogProvider } from "@/context/SignInDialogProvider";
import { addLocalFavorite, clearLocalFavorites } from "@/lib/me/local-favorites";
import NavMenu from "../NavMenu";

const session = vi.hoisted(() => ({ current: { data: null as unknown } }));
const sendVerificationOtp = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());
const switchLocale = vi.hoisted(() => vi.fn());

vi.mock("@/lib/analytics/analytics", () => ({ track }));

vi.mock("@/lib/auth-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-client")>()),
  authClient: {
    useSession: () => session.current,
    signOut: vi.fn(),
    emailOtp: { sendVerificationOtp },
  },
}));
vi.mock("next-intl", () => ({
  useTranslations: () =>
    Object.assign((key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key), {
      rich: (key: string) => key,
    }),
  useLocale: () => "zh",
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}));
vi.mock("@/hooks/useSwitchLocale", () => ({ useSwitchLocale: () => switchLocale }));
const viewport = vi.hoisted(() => ({ wide: true }));
vi.mock("@/hooks/useViewport", async (importActual) => ({
  ...(await importActual<typeof import("@/hooks/useViewport")>()),
  useBreakpoint: () => viewport.wide,
}));
const turnstileToken = vi.hoisted(() => ({
  current: Promise.resolve("turnstile-token") as Promise<string | null>,
}));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ container: () => {}, interactive: false, takeToken: () => turnstileToken.current }),
}));

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  clearLocalFavorites();
});

afterEach(() => {
  cleanup();
  viewport.wide = true;
  clearLocalFavorites();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
  turnstileToken.current = Promise.resolve("turnstile-token");
});

const menu = <NavMenu showGetApp onFeedback={vi.fn()} />;

async function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "menu" }));
  await screen.findByRole("menu");
}

function user(isAnonymous: boolean, image: string | null = null) {
  return { user: { id: "u1", name: "Iris", email: "iris@example.test", isAnonymous, image } };
}

describe("NavMenu", () => {
  it("offers sign-in first to an anonymous user", async () => {
    session.current = { data: user(true) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveTextContent("login");
    expect(screen.queryByRole("menuitem", { name: /myFavorites/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "profile" })).toBeNull();
  });

  it("shows myFavorites with a count badge to a guest with local favorites", async () => {
    session.current = { data: user(true) };
    addLocalFavorite("xf-56");
    addLocalFavorite("xf-23");

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    const favItem = screen.getByRole("menuitem", { name: /myFavorites/ });
    expect(favItem).toHaveAttribute("href", "/me#favorites");
    expect(favItem).toHaveTextContent("2");
  });

  it("shows the account to a signed-in user, with sign-out last", async () => {
    session.current = { data: user(false) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    expect(screen.queryByText("login")).toBeNull();
    expect(screen.getAllByRole("menuitem").at(-1)).toHaveTextContent("logout");
  });
  it("links the account menu to the profile page and no longer offers deletion", async () => {
    session.current = { data: user(false) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    expect(await screen.findByRole("menuitem", { name: "profile" })).toHaveAttribute("href", "/me");
    expect(screen.queryByRole("menuitem", { name: "deleteAccount" })).toBeNull();
  });

  it("lets the user resend the code once the cooldown ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    session.current = { data: user(true) };
    sendVerificationOtp.mockResolvedValue({ error: null });

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByText("login"));
    fireEvent.change(await screen.findByLabelText("emailLabel"), {
      target: { value: "iris@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sendCode" }));

    const resend = await screen.findByRole("button", { name: /^resendIn/ });
    expect(resend).toBeDisabled();
    expect(resend).toHaveTextContent('resendIn {"seconds":60}');

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    fireEvent.click(screen.getByRole("button", { name: "resendCode" }));

    await waitFor(() => expect(sendVerificationOtp).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: /^resendIn/ })).toBeDisabled();
  });

  it("sends the Turnstile token with the request for a code", async () => {
    session.current = { data: user(true) };
    sendVerificationOtp.mockResolvedValue({ error: null });

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByText("login"));
    fireEvent.change(await screen.findByLabelText("emailLabel"), {
      target: { value: "iris@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sendCode" }));

    await waitFor(() =>
      expect(sendVerificationOtp).toHaveBeenCalledWith({
        email: "iris@example.test",
        type: "sign-in",
        fetchOptions: { headers: { "x-captcha-response": "turnstile-token" } },
      }),
    );
  });

  it.each([
    ["Turnstile gives no token", null, undefined],
    ["the server rejects the token", "turnstile-token", { status: 403, code: "VERIFICATION_FAILED", message: "Captcha verification failed" }],
  ])("explains a failed bot check when %s", async (_case, token, error) => {
    turnstileToken.current = Promise.resolve(token);
    session.current = { data: user(true) };
    sendVerificationOtp.mockResolvedValue({ error });

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByText("login"));
    fireEvent.change(await screen.findByLabelText("emailLabel"), {
      target: { value: "iris@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sendCode" }));

    expect(await screen.findByText("botCheckFailed")).toBeInTheDocument();
    if (token === null) {
      expect(sendVerificationOtp).not.toHaveBeenCalled();
    }
  });

  it("holds the send button while the bot check runs", async () => {
    let pass!: (token: string) => void;
    turnstileToken.current = new Promise((resolve) => {
      pass = resolve;
    });
    session.current = { data: user(true) };
    sendVerificationOtp.mockResolvedValue({ error: null });

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByText("login"));
    fireEvent.change(await screen.findByLabelText("emailLabel"), {
      target: { value: "iris@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sendCode" }));

    expect(await screen.findByRole("button", { name: "verifying" })).toBeDisabled();
    expect(sendVerificationOtp).not.toHaveBeenCalled();

    await act(async () => pass("turnstile-token"));
    await waitFor(() => expect(sendVerificationOtp).toHaveBeenCalledTimes(1));
  });

  it("explains a rate-limited request in the UI language", async () => {
    session.current = { data: user(true) };
    sendVerificationOtp.mockResolvedValue({
      error: { status: 429, message: "Too many requests. Please try again later." },
    });

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByText("login"));
    fireEvent.change(await screen.findByLabelText("emailLabel"), {
      target: { value: "iris@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sendCode" }));

    expect(await screen.findByText("tooManyRequests")).toBeInTheDocument();
  });

  it("records opening the menu and the item picked in it", async () => {
    session.current = { data: user(true) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "about" }));

    expect(track.mock.calls).toEqual([
      ["nav_click", { item: "menu", place: "bar" }],
      ["nav_click", { item: "about", place: "menu" }],
    ]);
  });

  it("switches the language for any visitor, showing the current one checked", async () => {
    session.current = { data: null };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    const languages = within(screen.getByRole("group", { name: "language" }));
    expect(languages.getByRole("menuitemradio", { name: "中文" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(languages.getByRole("menuitemradio", { name: "English" }));

    expect(switchLocale).toHaveBeenCalledWith("en");
    expect(track).toHaveBeenLastCalledWith("nav_click", { item: "language", place: "menu" });
  });

  it("groups feedback and support after the site's own pages", async () => {
    session.current = { data: null };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(names.slice(-5)).toEqual(["about", "getApp", "GitHub", "feedback", "support"]);
  });

  it("leaves the site's sections to the header and the tab bar", async () => {
    session.current = { data: user(true) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    expect(screen.queryByRole("menuitem", { name: "compare" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "charts" })).toBeNull();
  });

  it("shows the account's picture in the menu button", () => {
    session.current = { data: user(false, "https://lh3.googleusercontent.com/a/photo") };

    const { container } = render(menu, { wrapper: SignInDialogProvider });

    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://lh3.googleusercontent.com/a/photo");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("falls back to initials when the picture is missing or fails to load", () => {
    session.current = { data: user(false, "https://lh3.googleusercontent.com/a/broken") };

    const { container } = render(menu, { wrapper: SignInDialogProvider });
    fireEvent.error(container.querySelector("img")!);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: "menu" })).toHaveTextContent("I");
  });
});

describe("NavMenu on a phone", () => {
  beforeEach(() => {
    viewport.wide = false;
  });

  it("offers the language as a row naming the current one, and GitHub with the other pages", async () => {
    session.current = { data: user(false) };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();

    expect(screen.getByRole("menuitem", { name: /language/ })).toHaveTextContent("中文");
    expect(screen.queryByRole("group", { name: "language" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "GitHub" })).toBeInTheDocument();
  });

  it("slides to the language list, switches from it and closes", async () => {
    session.current = { data: null };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /language/ }));

    expect(await screen.findByRole("menuitemradio", { name: "中文" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));

    expect(switchLocale).toHaveBeenCalledWith("en");
    expect(track).toHaveBeenLastCalledWith("nav_click", { item: "language", place: "menu" });
    await waitFor(() => expect(screen.queryByRole("menuitemradio")).toBeNull());
  });

  it("goes back from the language list to the main list", async () => {
    session.current = { data: null };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /language/ }));
    fireEvent.click(await screen.findByRole("button", { name: "back" }));

    expect(await screen.findByRole("menuitem", { name: "about" })).toBeInTheDocument();
    expect(switchLocale).not.toHaveBeenCalled();
  });

  it("closes after a page is picked and records it", async () => {
    session.current = { data: null };

    render(menu, { wrapper: SignInDialogProvider });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "about" }));

    expect(track).toHaveBeenLastCalledWith("nav_click", { item: "about", place: "menu" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });
});
