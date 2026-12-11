export type DonationChannel = "alipay" | "wechat" | "kofi";

/** How a tip code can be used here: scanned from another phone, used from a phone browser, or used inside WeChat. */
export type SupportDeviceMode = "desktop" | "phone" | "wechat";

/** Every way to tip, the one this visitor is likeliest to use first. */
export function donationChannels(locale: string, mode: SupportDeviceMode = "desktop"): DonationChannel[] {
  if (locale !== "zh") {
    return mode === "wechat" ? ["wechat", "kofi", "alipay"] : ["kofi", "alipay", "wechat"];
  }
  return mode === "phone" ? ["alipay", "wechat", "kofi"] : ["wechat", "alipay", "kofi"];
}

export const KOFI_URL = "https://ko-fi.com/sentacraft";

/** 720px, three times the dialog's 240px slot; a new code replaces the file under the same name. */
export const WECHAT_QR_SRC = "/wechat-qr.jpg";

/** What the Alipay code encodes; ALIPAY_QR_SRC is that code as an image, so replace both together. */
export const ALIPAY_QR_URL = "https://qr.alipay.com/tsx15184nbkljimedkwp892";

export const ALIPAY_QR_SRC = "/alipay-qr.png";

/** Opens the Alipay app on the code's payment page; 20000067 is Alipay's built-in web view. */
export function alipayLaunchUrl(qrUrl = ALIPAY_QR_URL): string {
  return `alipays://platformapi/startapp?appId=20000067&url=${encodeURIComponent(qrUrl)}`;
}

/** Where a support dialog was opened from, for analytics. */
export const SUPPORT_ENTRIES = [
  "menu",
  "nav",
  "page_end",
  "review_strip",
  "poster_toast",
  "revisit",
  "deep_browse",
  "iris_turns",
  "iris_helpful",
  "iris_limit",
] as const;

export type SupportEntry = (typeof SUPPORT_ENTRIES)[number];
