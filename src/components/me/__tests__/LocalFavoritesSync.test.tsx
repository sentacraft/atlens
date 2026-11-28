// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { addLocalFavorite, clearLocalFavorites, getLocalFavoritesSnapshot } from "@/lib/me/local-favorites";
import LocalFavoritesSync from "../LocalFavoritesSync";

const mocks = vi.hoisted(() => ({
  session: { data: null as unknown, isPending: false },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/auth-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-client")>()),
  authClient: { useSession: () => mocks.session },
}));

function renderSync() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateQueries = vi.spyOn(client, "invalidateQueries");
  const view = () => (
    <QueryClientProvider client={client}>
      <LocalFavoritesSync />
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(view(), { reactStrictMode: true });
  return { invalidateQueries, rerender: () => rerender(view()), unmount };
}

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
  clearLocalFavorites();
  mocks.session = { data: { user: { id: "u1", name: "Iris", email: "iris@example.test", isAnonymous: false } }, isPending: false };
});

afterEach(() => {
  cleanup();
  clearLocalFavorites();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("LocalFavoritesSync", () => {
  it("merges local favorites into the signed-in account, clears storage, and notifies", async () => {
    addLocalFavorite("xf-56");
    addLocalFavorite("xf-23");
    const fetchMock = vi.fn(async () => Response.json({ added: 2, skippedLimit: 0 }));
    vi.stubGlobal("fetch", fetchMock);

    const { invalidateQueries } = renderSync();

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/me/favorites/merge",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ lensIds: ["xf-23", "xf-56"] }),
        }),
      ),
    );
    await waitFor(() => expect(getLocalFavoritesSnapshot()).toEqual([]));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["me", "favorites", "u1"] });
    expect(mocks.toast).toHaveBeenCalledWith('favoritesSynced {"count":2}', { id: "favorites-synced" });
  });

  it("stays silent when merged favorites already existed in the account", async () => {
    addLocalFavorite("xf-56");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ added: 0, skippedLimit: 0 })));

    renderSync();

    await waitFor(() => expect(getLocalFavoritesSnapshot()).toEqual([]));
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("preserves and then syncs a favorite added in another tab during the merge", async () => {
    addLocalFavorite("xf-56");
    const first = Promise.withResolvers<Response>();
    const second = Promise.withResolvers<Response>();
    const fetchMock = vi.fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    vi.stubGlobal("fetch", fetchMock);

    renderSync();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    act(() => {
      const key = "atlens_local_favorites";
      localStorage.setItem(key, JSON.stringify(["xf-23", "xf-56"]));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
    expect(fetchMock).toHaveBeenCalledOnce();

    await act(async () => first.resolve(Response.json({ added: 1, skippedLimit: 0 })));

    expect(getLocalFavoritesSnapshot()).toEqual(["xf-23"]);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2, "/api/me/favorites/merge", expect.objectContaining({ body: JSON.stringify({ lensIds: ["xf-23"] }) }),
    );
    await act(async () => second.resolve(Response.json({ added: 1, skippedLimit: 0 })));
    expect(getLocalFavoritesSnapshot()).toEqual([]);
  });

  it("keeps local favorites after failure and retries only when the snapshot changes", async () => {
    addLocalFavorite("xf-56");
    const first = Promise.withResolvers<Response>();
    const fetchMock = vi.fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockImplementation(async () => new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = renderSync();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await act(async () => first.resolve(new Response(null, { status: 500 })));
    rerender();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(getLocalFavoritesSnapshot()).toEqual(["xf-56"]);
    expect(mocks.toast).not.toHaveBeenCalled();

    await act(async () => addLocalFavorite("xf-23"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getLocalFavoritesSnapshot()).toEqual(["xf-23", "xf-56"]);
  });

  it("ignores the previous user's response and leaves the new user's request in flight", async () => {
    addLocalFavorite("xf-56");
    const first = Promise.withResolvers<Response>();
    const second = Promise.withResolvers<Response>();
    const third = Promise.withResolvers<Response>();
    const fetchMock = vi.fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    vi.stubGlobal("fetch", fetchMock);
    const { invalidateQueries, rerender } = renderSync();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    mocks.session.data = { user: { id: "u2", name: "User", email: "user@example.test", isAnonymous: false } };
    rerender();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await act(async () => first.resolve(Response.json({ added: 1, skippedLimit: 0 })));
    act(() => addLocalFavorite("xf-23"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getLocalFavoritesSnapshot()).toEqual(["xf-23", "xf-56"]);
    expect(invalidateQueries).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();

    await act(async () => second.resolve(Response.json({ added: 1, skippedLimit: 0 })));
    expect(invalidateQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: ["me", "favorites", "u2"] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await act(async () => third.resolve(Response.json({ added: 1, skippedLimit: 0 })));
    expect(getLocalFavoritesSnapshot()).toEqual([]);
  });

  it("ignores a merge response after unmount", async () => {
    addLocalFavorite("xf-56");
    const request = Promise.withResolvers<Response>();
    const fetchMock = vi.fn(() => request.promise);
    vi.stubGlobal("fetch", fetchMock);
    const { invalidateQueries, unmount } = renderSync();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    unmount();
    await act(async () => request.resolve(Response.json({ added: 1, skippedLimit: 0 })));

    expect(getLocalFavoritesSnapshot()).toEqual(["xf-56"]);
    expect(invalidateQueries).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });
});
