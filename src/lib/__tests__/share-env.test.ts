import { describe, expect, it, vi } from "vitest";
import { classifyShareEnv, shareLink, tryNativeShare, type ShareDevice } from "@/lib/share-env";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)";
const ANDROID_CHROME = `${ANDROID} Chrome/140.0.0.0 Mobile Safari/537.36`;
const IPHONE_SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`;

type Row = [name: string, userAgent: string, maxTouchPoints: number, device: ShareDevice, link: boolean, file: boolean];

const MATRIX: Row[] = [
  ["macOS Chrome", MAC_CHROME, 0, "desktop", false, false],
  ["Windows Edge", `${WINDOWS} Edg/140.0.0.0`, 0, "desktop", false, false],
  ["macOS Safari", `${MAC} Version/18.0 Safari/605.1.15`, 0, "desktop", false, false],
  ["iOS Safari", IPHONE_SAFARI, 5, "phone", true, true],
  ["iPadOS Safari", `${MAC} Version/18.0 Safari/605.1.15`, 5, "phone", true, true],
  ["iPad Chrome asking for the desktop site", `${MAC} CriOS/140.0.0.0 Version/18.0 Safari/604.1`, 5, "phone", true, false],
  ["iOS Chrome", `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, 5, "phone", true, false],
  ["iOS Firefox", `${IPHONE} FxiOS/142.0 Mobile/15E148 Safari/605.1.15`, 5, "phone", true, false],
  ["iOS Edge", `${IPHONE} EdgiOS/140.0 Version/18.0 Mobile/15E148 Safari/604.1`, 5, "phone", true, false],
  ["iOS WeChat", `${IPHONE} Mobile/15E148 MicroMessenger/8.0.50`, 5, "in_app", false, false],
  ["Android WeChat", `${ANDROID_CHROME} MicroMessenger/8.0.50`, 5, "in_app", false, false],
  ["Douyin", `${ANDROID_CHROME} aweme_290000 Aweme/29.0`, 5, "in_app", false, false],
  ["Xiaohongshu", `${IPHONE} Mobile/15E148 xhsdiscover/8.0`, 5, "in_app", false, false],
  ["Weibo", `${IPHONE} Mobile/15E148 Weibo (iPhone15,2__weibo__14.0)`, 5, "in_app", false, false],
  ["QQ", `${ANDROID_CHROME} QQ/9.0.0`, 5, "in_app", false, false],
  ["Alipay", `${ANDROID_CHROME} AlipayClient/10.6`, 5, "in_app", false, false],
  ["Android Chrome", ANDROID_CHROME, 5, "phone", true, true],
  ["Firefox Android", "Mozilla/5.0 (Android 15; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0", 5, "phone", true, true],
];

const classify = (userAgent: string, maxTouchPoints: number) =>
  classifyShareEnv({ userAgent, maxTouchPoints, canShare: true, canShareFile: true });

describe("classifyShareEnv", () => {
  it.each(MATRIX)("%s", (_name, userAgent, maxTouchPoints, device, link, file) => {
    expect(classify(userAgent, maxTouchPoints)).toMatchObject({
      device,
      isDesktopDevice: device === "desktop",
      canNativeShareLink: link,
      canNativeShareFile: file,
    });
  });

  it.each([
    ["macOS", `${MAC} MicroMessenger/6.8.0 MacWechat`],
    ["Windows", `${WINDOWS} MicroMessenger/7.0.20 WindowsWechat`],
  ])("keeps WeChat on %s a desktop", (_name, userAgent) => {
    expect(classify(userAgent, 0)).toMatchObject({ device: "desktop", isWeChat: true, canNativeShareLink: false });
  });
});

const rejection = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }));

describe("tryNativeShare", () => {
  it.each([
    ["shared", () => Promise.resolve()],
    ["aborted", rejection("AbortError")],
    ["activation_expired", rejection("NotAllowedError")],
    ["failed", rejection("TypeError")],
  ])("resolves %s", async (outcome, shareFn) => {
    await expect(tryNativeShare({}, shareFn)).resolves.toBe(outcome);
  });
});

describe("shareLink", () => {
  const link = { url: "https://atlens.app/en", text: "Atlens" };
  const phone = classify(IPHONE_SAFARI, 5);
  const desktop = classify(MAC_CHROME, 0);

  const deps = (env = phone, share: () => Promise<void> = () => Promise.resolve()) => ({
    env,
    shareFn: vi.fn(share),
    writeClipboard: vi.fn<(text: string) => Promise<void>>(async () => {}),
  });

  it("copies on a desktop without opening the share sheet", async () => {
    const d = deps(desktop);
    await expect(shareLink(link, d)).resolves.toBe("copied");
    expect(d.shareFn).not.toHaveBeenCalled();
    expect(d.writeClipboard).toHaveBeenCalledWith(link.url);
  });

  it("shares the link and text on a phone", async () => {
    const d = deps();
    await expect(shareLink(link, d)).resolves.toBe("shared");
    expect(d.shareFn).toHaveBeenCalledWith(link);
    expect(d.writeClipboard).not.toHaveBeenCalled();
  });

  it("leaves the clipboard alone when the visitor cancels", async () => {
    const d = deps(phone, rejection("AbortError"));
    await expect(shareLink(link, d)).resolves.toBe("aborted");
    expect(d.writeClipboard).not.toHaveBeenCalled();
  });

  it("copies when the share sheet is refused", async () => {
    const d = deps(phone, rejection("NotAllowedError"));
    await expect(shareLink(link, d)).resolves.toBe("copied");
    expect(d.writeClipboard).toHaveBeenCalledWith(link.url);
  });

  it("reports a clipboard failure", async () => {
    const d = { ...deps(desktop), writeClipboard: () => Promise.reject(new Error("denied")) };
    await expect(shareLink(link, d)).resolves.toBe("copy_failed");
  });
});
