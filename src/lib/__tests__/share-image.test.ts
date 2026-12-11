// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Options = { onCreateForeignObjectSvg?: () => void };
type Context = Options & { drawImageCount: number };

const lib = vi.hoisted(() => {
  // As on WebKit: the library counts one redraw per embedded image, then calls the hook.
  const draw = (context: Context) => {
    context.drawImageCount = 179;
    context.onCreateForeignObjectSvg?.();
  };
  const state = {
    context: undefined as Context | undefined,
    createContext: vi.fn(async (_node: Node, options: Options) => {
      state.context = { ...options, drawImageCount: 0 };
      return state.context;
    }),
    destroyContext: vi.fn(),
    domToBlob: vi.fn(async (context: Context) => {
      draw(context);
      return new Blob(["png"], { type: "image/png" });
    }),
    domToJpeg: vi.fn(async (context: Context) => {
      draw(context);
      return "data:image/jpeg;base64,";
    }),
    domToPng: vi.fn(async (context: Context) => {
      draw(context);
      return "data:image/png;base64,";
    }),
  };
  return state;
});
vi.mock("modern-screenshot", () => ({
  createContext: lib.createContext,
  destroyContext: lib.destroyContext,
  domToBlob: lib.domToBlob,
  domToJpeg: lib.domToJpeg,
  domToPng: lib.domToPng,
}));

import { downloadBlob, rasterizePoster, rasterizePosterDataUrl, saveImage } from "@/lib/share-image";

function posterNode() {
  const node = document.createElement("div");
  node.appendChild(document.createElement("img"));
  HTMLImageElement.prototype.decode = vi.fn(async () => undefined);
  return node;
}

describe("rasterizePoster", () => {
  it("bounds WebKit's per-image redraws, which hang a phone on a poster with many lens images", async () => {
    await expect(rasterizePoster(posterNode())).resolves.toBeInstanceOf(Blob);

    expect(lib.context!.drawImageCount).toBeGreaterThan(0);
    expect(lib.context!.drawImageCount).toBeLessThanOrEqual(4);
  });

  it("renders a data URL for the lightbox, so a long press can save it", async () => {
    await expect(rasterizePosterDataUrl(posterNode())).resolves.toMatch(/^data:image\/png/);

    expect(lib.domToPng).toHaveBeenCalled();
    expect(lib.destroyContext).toHaveBeenCalledWith(lib.context);
  });
});

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`;

describe("saving a file", () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>();
  const click = vi.fn();
  const revoke = vi.fn();

  function browser(userAgent: string) {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 5, share, canShare: () => true });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    share.mockReset().mockResolvedValue(undefined);
    click.mockReset();
    revoke.mockReset();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(click);
    URL.createObjectURL = vi.fn(() => "blob:poster");
    URL.revokeObjectURL = revoke;
    vi.stubGlobal("fetch", vi.fn(async () => new Response("png", { headers: { "content-type": "image/png" } })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps the object URL alive long enough for the download to start", () => {
    downloadBlob(new Blob(["x"]), "x.png");

    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(39_999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:poster");
  });

  it.each([
    ["a desktop", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36"],
    ["an iOS WKWebView browser", `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`],
    ["an in-app browser", `${IPHONE} Mobile/15E148 MicroMessenger/8.0.50`],
  ])("downloads on %s without opening the share sheet", async (_name, userAgent) => {
    browser(userAgent);

    await expect(saveImage("/qr.png", "qr.png")).resolves.toBe(true);

    expect(share).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("does nothing more when the visitor cancels the share sheet", async () => {
    browser(SAFARI);
    share.mockRejectedValue(Object.assign(new Error(), { name: "AbortError" }));

    await expect(saveImage("/qr.png", "qr.png")).resolves.toBe(false);

    expect(click).not.toHaveBeenCalled();
  });

  it("downloads when the share sheet is refused", async () => {
    browser(SAFARI);
    share.mockRejectedValue(Object.assign(new Error(), { name: "NotAllowedError" }));

    await expect(saveImage("/qr.png", "qr.png")).resolves.toBe(true);

    expect(share).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("rejects instead of saving an error page", async () => {
    browser(SAFARI);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("missing", { status: 404 })));

    await expect(saveImage("/qr.png", "qr.png")).rejects.toThrow("404");

    expect(click).not.toHaveBeenCalled();
  });
});
