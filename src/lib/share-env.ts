export type ShareDevice = "desktop" | "phone" | "in_app";

export interface ShareEnv {
  device: ShareDevice;
  isDesktopDevice: boolean;
  isMobileDevice: boolean;
  isWeChat: boolean;
  canNativeShareLink: boolean;
  canNativeShareFile: boolean;
}

export const IN_APP_BROWSER_UA =
  /MicroMessenger|Aweme|BytedanceWebview|TikTok|xhsdiscover|Weibo|QQ\/|AlipayClient|FBAN|FBAV|Instagram|Line\//i;

// iOS browsers other than Safari report canShare({ files }) but share() only downloads the file.
export const IOS_WKWEBVIEW_BROWSER_UA = /CriOS|FxiOS|EdgiOS|OPiOS|GSA/i;

export function isMobileUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  // iPadOS asks for desktop sites with a Mac user agent; only the touch points give it away.
  return /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function isWeChatUserAgent(userAgent: string): boolean {
  return /MicroMessenger/i.test(userAgent);
}

export function classifyShareEnv(input: {
  userAgent: string;
  maxTouchPoints: number;
  canShare: boolean;
  canShareFile: boolean;
}): ShareEnv {
  const isMobileDevice = isMobileUserAgent(input.userAgent, input.maxTouchPoints);
  const device: ShareDevice = !isMobileDevice ? "desktop" : IN_APP_BROWSER_UA.test(input.userAgent) ? "in_app" : "phone";
  const canNativeShareLink = device === "phone" && input.canShare;
  return {
    device,
    isDesktopDevice: device === "desktop",
    isMobileDevice,
    isWeChat: isWeChatUserAgent(input.userAgent),
    canNativeShareLink,
    canNativeShareFile: canNativeShareLink && input.canShareFile && !IOS_WKWEBVIEW_BROWSER_UA.test(input.userAgent),
  };
}

export function detectBrowserShareEnv(): ShareEnv {
  if (typeof navigator === "undefined") {
    return classifyShareEnv({ userAgent: "", maxTouchPoints: 0, canShare: false, canShareFile: false });
  }
  let canShareFile = false;
  if (typeof navigator.canShare === "function") {
    try {
      canShareFile = navigator.canShare({ files: [new File(["x"], "test.png", { type: "image/png" })] });
    } catch {
      canShareFile = false;
    }
  }
  return classifyShareEnv({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    canShare: typeof navigator.share === "function",
    canShareFile,
  });
}

export type NativeShareOutcome = "shared" | "aborted" | "activation_expired" | "failed";

/** Opens the system share sheet. Call it before any await when the tap's user activation must still hold. */
export async function tryNativeShare(
  data: ShareData,
  shareFn: (d: ShareData) => Promise<void> = (d) => navigator.share(d),
): Promise<NativeShareOutcome> {
  try {
    await shareFn(data);
    return "shared";
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === "AbortError") {
      return "aborted";
    }
    return name === "NotAllowedError" ? "activation_expired" : "failed";
  }
}

/** Shares a link through the system sheet on phones that have one, and copies it everywhere else. */
export async function shareLink(
  opts: { url: string; text: string },
  deps: {
    env?: ShareEnv;
    shareFn?: (d: ShareData) => Promise<void>;
    writeClipboard?: (text: string) => Promise<void>;
  } = {},
): Promise<"shared" | "aborted" | "copied" | "copy_failed"> {
  const env = deps.env ?? detectBrowserShareEnv();
  const writeClipboard = deps.writeClipboard ?? ((text: string) => navigator.clipboard.writeText(text));
  if (env.canNativeShareLink) {
    const outcome = await tryNativeShare({ url: opts.url, text: opts.text }, deps.shareFn);
    if (outcome === "shared" || outcome === "aborted") {
      return outcome;
    }
  }
  try {
    await writeClipboard(opts.url);
    return "copied";
  } catch {
    return "copy_failed";
  }
}
