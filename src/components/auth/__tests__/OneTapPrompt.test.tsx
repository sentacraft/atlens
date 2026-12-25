// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { SITE } from "@/config/site";
import OneTapPrompt from "../OneTapPrompt";

const mocks = vi.hoisted(() => ({
  useSession: vi.fn(),
  oneTap: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  accountUser: (session: { user?: { isAnonymous?: boolean } } | null) =>
    session?.user && !session.user.isAnonymous ? session.user : undefined,
  authClient: {
    useSession: mocks.useSession,
    oneTap: mocks.oneTap,
  },
}));

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, "readyState", { configurable: true, value: state });
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.useSession.mockReturnValue({ data: null, isPending: false });
  mocks.oneTap.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("location", { host: SITE.host, href: `https://${SITE.host}/en` });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setReadyState("complete");
});

describe("OneTapPrompt", () => {
  it("waits for window load before starting the 3s delay", () => {
    setReadyState("interactive");
    render(<OneTapPrompt paused={false} />);

    act(() => vi.advanceTimersByTime(10_000));
    expect(mocks.oneTap).not.toHaveBeenCalled();

    act(() => {
      setReadyState("complete");
      window.dispatchEvent(new Event("load"));
    });
    act(() => vi.advanceTimersByTime(2999));
    expect(mocks.oneTap).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(mocks.oneTap).toHaveBeenCalledExactlyOnceWith({ callbackURL: `https://${SITE.host}/en` });
  });

  it("swallows script load failures without an unhandled rejection", async () => {
    setReadyState("complete");
    mocks.oneTap.mockRejectedValueOnce(new Error("Failed to load Google Identity Services script"));
    render(<OneTapPrompt paused={false} />);

    await act(async () => {
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    });
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
  });

  it("cancels the load listener if paused before window load", () => {
    setReadyState("interactive");
    const { rerender } = render(<OneTapPrompt paused={false} />);

    rerender(<OneTapPrompt paused />);
    act(() => {
      setReadyState("complete");
      window.dispatchEvent(new Event("load"));
      vi.advanceTimersByTime(5000);
    });
    expect(mocks.oneTap).not.toHaveBeenCalled();
  });

  it("clears the delay timer if paused after window load", () => {
    setReadyState("complete");
    const { rerender } = render(<OneTapPrompt paused={false} />);

    act(() => vi.advanceTimersByTime(1500));
    rerender(<OneTapPrompt paused />);
    act(() => vi.advanceTimersByTime(5000));
    expect(mocks.oneTap).not.toHaveBeenCalled();
  });
});
