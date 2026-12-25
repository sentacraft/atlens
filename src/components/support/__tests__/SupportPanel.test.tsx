// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act } from "react";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";
import { ALIPAY_QR_SRC, alipayLaunchUrl } from "@/lib/support";
import SupportPanel from "../SupportPanel";

// `hydrating` stands in for useSyncExternalStore's server snapshot, which knows no device.
const device = vi.hoisted(() => ({ mobile: false, wechat: false }));
const track = vi.hoisted(() => vi.fn());
const saveImage = vi.hoisted(() => vi.fn(async () => true));
const submitSupporterClaim = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@/lib/analytics/analytics", () => ({ track }));
vi.mock("@/lib/share-image", () => ({ saveImage }));
vi.mock("@/lib/supporter-claim-client", () => ({ submitSupporterClaim }));

vi.mock("@/hooks/useViewport", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = () => () => {};
  return {
    useIsMobileDevice: () => useSyncExternalStore(subscribe, () => device.mobile, () => false),
    useIsWeChatBrowser: () => useSyncExternalStore(subscribe, () => device.wechat, () => false),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  track.mockClear();
  saveImage.mockClear();
  submitSupporterClaim.mockReset().mockResolvedValue(undefined);
  device.mobile = false;
  device.wechat = false;
  document.body.innerHTML = "";
});

// The app types messages as en.json; zh.json has the same keys with other literals.
const MESSAGES = { en, zh: zh as unknown as typeof en };

function panel(locale: "en" | "zh", placement: "dialog" | "about" = "dialog") {
  return (
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <SupportPanel placement={placement} />
    </NextIntlClientProvider>
  );
}

const renderPanel = (locale: "en" | "zh", placement: "dialog" | "about" = "dialog") => render(panel(locale, placement));

function tabNames(): string[] {
  return screen.getAllByRole("tab").map((tab) => tab.textContent ?? "");
}

function selectedTab(): string {
  return screen.getByRole("tab", { selected: true }).textContent ?? "";
}

// jsdom cannot navigate; stop the link and keep its click handler.
function follow(link: HTMLElement) {
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
}

describe("SupportPanel", () => {
  it("opens on Ko-fi on the English site, with Alipay and WeChat a tab away", () => {
    renderPanel("en");

    expect(tabNames()).toEqual(["Ko-fi", en.Support.alipayTitle, en.Support.wechatTitle]);
    expect(selectedTab()).toBe("Ko-fi");
    expect(screen.getByRole("link", { name: /Support on Ko-fi/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: en.Support.wechatTitle }));

    expect(screen.getByRole("img", { name: en.Support.wechatQrAlt })).toBeInTheDocument();
  });

  it("opens on the WeChat code on a Chinese desktop, with the Alipay code a tab away", () => {
    renderPanel("zh");

    expect(tabNames()).toEqual([zh.Support.wechatTitle, zh.Support.alipayTitle, "Ko-fi"]);
    expect(selectedTab()).toBe(zh.Support.wechatTitle);
    expect(screen.getByRole("img", { name: zh.Support.wechatQrAlt })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: zh.Support.wechatSave })).not.toBeInTheDocument();
    expect(screen.queryByText(zh.Support.wechatPressHint)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: zh.Support.alipayTitle }));

    expect(screen.getByRole("link", { name: zh.Support.alipayEnlarge })).toHaveAttribute("href", ALIPAY_QR_SRC);
  });

  it("opens on Alipay in a Chinese phone browser, launching the app with the code to fall back on", () => {
    device.mobile = true;
    renderPanel("zh");

    expect(tabNames()).toEqual([zh.Support.alipayTitle, zh.Support.wechatTitle, "Ko-fi"]);
    expect(selectedTab()).toBe(zh.Support.alipayTitle);
    expect(screen.getByRole("img", { name: zh.Support.alipayQrAlt })).toBeInTheDocument();

    const launch = screen.getByRole("link", { name: zh.Support.alipayLaunchButton });
    expect(launch).toHaveAttribute("href", alipayLaunchUrl());
    follow(launch);
    expect(track).toHaveBeenLastCalledWith("support_channel", { channel: "alipay", action: "clicked", device: "phone" });

    fireEvent.click(screen.getByRole("button", { name: zh.Support.alipaySave }));
    expect(saveImage).toHaveBeenCalledWith(ALIPAY_QR_SRC, "atlens-alipay.png");
    expect(track).toHaveBeenCalledTimes(2);
  });

  it("moves to Alipay once hydration learns the visitor is on a phone", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(panel("zh"));
    document.body.appendChild(container);
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe(zh.Support.wechatTitle);

    device.mobile = true;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, panel("zh"));
    });

    expect(selectedTab()).toBe(zh.Support.alipayTitle);
    expect(track).not.toHaveBeenCalled();
    await act(async () => root?.unmount());
  });

  it("offers to save the WeChat code in a phone browser", () => {
    device.mobile = true;
    renderPanel("zh");

    fireEvent.click(screen.getByRole("tab", { name: zh.Support.wechatTitle }));

    expect(screen.getByRole("button", { name: zh.Support.wechatSave })).toBeInTheDocument();
    expect(screen.getByText(zh.Support.wechatSaveHint)).toBeInTheDocument();
  });

  it("opens on WeChat inside WeChat, with both codes outside a link", () => {
    device.mobile = true;
    device.wechat = true;
    renderPanel("zh");

    expect(selectedTab()).toBe(zh.Support.wechatTitle);
    expect(screen.getByText(zh.Support.wechatPressHint)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: zh.Support.wechatSave })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: zh.Support.wechatQrAlt }).closest("a")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: zh.Support.alipayTitle }));

    expect(screen.getByText(zh.Support.alipayWechatHint)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: zh.Support.alipayQrAlt }).closest("a")).toBeNull();
  });

  it("opens on WeChat with Ko-fi next on the English site inside WeChat", () => {
    device.mobile = true;
    device.wechat = true;
    renderPanel("en");

    expect(tabNames()).toEqual([en.Support.wechatTitle, "Ko-fi", en.Support.alipayTitle]);
    expect(selectedTab()).toBe(en.Support.wechatTitle);
    expect(screen.getByText(en.Support.wechatPressHint)).toBeInTheDocument();
  });

  it("copies the site link on a desktop, even one with a share sheet", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 0, share, clipboard: { writeText } });
    renderPanel("en");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.Support.share }));
    });

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("src=site_link"));
    expect(share).not.toHaveBeenCalled();
  });

  describe("analytics", () => {
    it("records switching to another channel, with the device", () => {
      renderPanel("en");

      fireEvent.click(screen.getByRole("tab", { name: en.Support.alipayTitle }));

      expect(track).toHaveBeenCalledWith("support_channel", { channel: "alipay", action: "switched", device: "desktop" });
    });

    it("records a click on Ko-fi's button", () => {
      device.mobile = true;
      renderPanel("en");

      follow(screen.getByRole("link", { name: /Support on Ko-fi/ }));

      expect(track).toHaveBeenCalledWith("support_channel", { channel: "kofi", action: "clicked", device: "phone" });
    });

    it("records enlarging the WeChat code", () => {
      renderPanel("zh");

      follow(screen.getByRole("link", { name: zh.Support.wechatEnlarge }));

      expect(track).toHaveBeenCalledWith("support_channel", { channel: "wechat", action: "clicked", device: "desktop" });
    });
  });

  describe("supporter claim strip", () => {
    it("opens inline in the dialog, submits with the active channel, and marks support claimed", async () => {
      const storage = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
      });
      renderPanel("zh", "dialog");

      fireEvent.click(screen.getByRole("button", { name: zh.Support.claimOpen }));
      fireEvent.change(screen.getByLabelText(zh.Support.claimPlaceholder), { target: { value: "Sillycon" } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: zh.Support.claimSubmit }));
      });

      expect(submitSupporterClaim).toHaveBeenCalledWith({
        name: "Sillycon",
        source: "dialog",
        channel: "wechat",
      });
      expect(track).toHaveBeenCalledWith("supporter_claim", { source: "dialog", channel: "wechat" });
      expect(storage.get("atlens_support_claimed")).toBe("1");
      expect(screen.getByText(zh.Support.claimDone)).toBeInTheDocument();
    });

    it("returns to the idle strip when cancelled via close button or Escape", () => {
      renderPanel("zh", "dialog");

      fireEvent.click(screen.getByRole("button", { name: zh.Support.claimOpen }));
      fireEvent.click(screen.getByRole("button", { name: zh.Support.close }));
      expect(screen.getByRole("button", { name: zh.Support.claimOpen })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: zh.Support.claimOpen }));
      fireEvent.keyDown(screen.getByLabelText(zh.Support.claimPlaceholder), { key: "Escape" });
      expect(screen.getByRole("button", { name: zh.Support.claimOpen })).toBeInTheDocument();
    });

    it("omits the claim strip on the About page where the supporters section provides it", () => {
      renderPanel("zh", "about");

      expect(screen.queryByRole("button", { name: zh.Support.claimOpen })).not.toBeInTheDocument();
    });
  });
});
