"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Popover } from "@base-ui/react/popover";
import { Drawer } from "@base-ui/react/drawer";
import { Tabs } from "@base-ui/react/tabs";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Share2, Copy, Check, Download, Loader2, Expand } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHIP_ACTIVE_CLS, CHIP_BASE_CLS, CHIP_IDLE_CLS, DRAWER_BACKDROP_MOTION_CLS, DRAWER_POPUP_MOTION_CLS, SEGMENTED_INDICATOR_CLS, SEGMENTED_LIST_CLS, SEGMENTED_TAB_CLS, UTILITY_BTN_CLS } from "@/config/ui-tokens";
import { downloadBlob, rasterizePoster } from "@/lib/share-image";
import { shareLink, tryNativeShare } from "@/lib/share-env";
import { track } from "@/lib/analytics/analytics";
import { useShareCapabilities } from "@/hooks/useShareCapabilities";
import { useLightbox } from "@/hooks/useLightbox";
import { LightboxDialog } from "./LightboxDialog";
import { useSupportDialog } from "@/context/SupportDialogProvider";
import { browserPromptStore, claimPrompt, recordSupportAction } from "@/lib/support-prompts";
import { aboutPath } from "@/lib/url/routes";
import { withSource } from "@/lib/url/source";

const PREVIEW_W = 352;
const PREVIEW_H = 310;
const PRIMARY_ACTION_CLS =
  "flex flex-1 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-50 transition-colors hover:bg-zinc-700 disabled:opacity-40";

/** An image the page offers alongside its link, rendered at full size, previewed scaled down, rasterized on demand. */
export interface SharePoster {
  /** Names the poster in the picker when a page offers more than one. */
  label: string;
  /** Rendered with the page URL as it was when the panel opened, for the poster's QR code. */
  content: (shareUrl: string) => React.ReactNode;
  /** Natural width in px; the preview scales the poster down to fit the panel. */
  width: number;
  fileName: string;
  /** Text the system share sheet sends with the image. */
  imageText: string;
  /** Controls beside the image buttons, such as the lens poster's customize popover. */
  extraActions?: React.ReactNode;
}

interface ShareButtonProps {
  heading: string;
  caption?: string;
  /** Text the system share sheet sends with the link. */
  shareText: string;
  /** The images on offer; none shares the link only, several get a picker. */
  posters: SharePoster[];
  /**
   * `utility`: a page's top-row action, its "Share" label hidden on narrow screens. `section`: beside
   * a section heading, labelled with the panel's heading. `fab`: the floating round button.
   */
  trigger: "utility" | "section" | "fab";
}

const TRIGGER_CLS = {
  utility: UTILITY_BTN_CLS,
  section: cn(UTILITY_BTN_CLS, "shrink-0"),
  fab: "flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-zinc-900 text-white shadow-lg outline-none transition-colors hover:bg-zinc-700 focus-visible:ring-2 focus-visible:ring-zinc-400",
};

export function ShareButton({ heading, caption, shareText, posters, trigger }: ShareButtonProps) {
  const t = useTranslations("Share");
  const tSupport = useTranslations("Support");
  const openSupport = useSupportDialog();

  const { mounted, usePopoverLayout, device, canNativeShareLink, canNativeShareFile } = useShareCapabilities();

  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [posterGenerating, setPosterGenerating] = useState(false);
  const [posterIndex, setPosterIndex] = useState(0);
  const poster: SharePoster | undefined = posters[posterIndex] ?? posters[0];

  const posterRef = useRef<HTMLDivElement | null>(null);
  const lightbox = useLightbox(posterRef);
  const [posterHeight, setPosterHeight] = useState(0);
  const resizeObserver = useRef<ResizeObserver | null>(null);
  // A callback ref: the poster mounts inside a portal only once the panel opens.
  const attachPoster = useCallback((el: HTMLDivElement | null) => {
    posterRef.current = el;
    resizeObserver.current?.disconnect();
    if (el) {
      resizeObserver.current = new ResizeObserver(() => setPosterHeight(el.scrollHeight));
      resizeObserver.current.observe(el);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setShareUrl(window.location.href);
    }
  }, [open]);

  // A rendered image kept for a second tap, once the first tap's user activation ran out.
  const cachedShareFileRef = useRef<{ key: string; file: File } | null>(null);
  useEffect(() => {
    cachedShareFileRef.current = null;
  }, [open, posterIndex, posterHeight]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(withSource(window.location.href, "share_copy"));
      setCopyFailed(false);
      setCopied(true);
      track("share_action", { method: "copy_link" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2000);
    }
  }, []);

  const handleNativeShare = useCallback(async () => {
    const result = await shareLink({ url: withSource(window.location.href, "share_sheet"), text: shareText });
    if (result === "shared") {
      track("share_action", { method: "native" });
    } else if (result === "copied") {
      setCopyFailed(false);
      setCopied(true);
      track("share_action", { method: "copy_link" });
      setTimeout(() => setCopied(false), 2000);
    } else if (result === "copy_failed") {
      toast.error(t("shareFailed"));
    }
  }, [shareText, t]);

  const offerSupport = useCallback(
    (title: string) => {
      if (!claimPrompt(browserPromptStore(), "poster")) {
        return;
      }
      track("support_prompt", { prompt: "poster_toast", action: "shown" });
      toast(title, {
        description: tSupport("posterBody"),
        duration: 8000,
        action: {
          label: tSupport("posterAction"),
          onClick: () => {
            recordSupportAction(browserPromptStore(), "opened");
            track("support_prompt", { prompt: "poster_toast", action: "opened" });
            openSupport("poster_toast");
          },
        },
      });
    },
    [openSupport, tSupport],
  );

  const handleDownload = useCallback(async () => {
    if (!posterRef.current) {
      return;
    }
    setPosterGenerating(true);
    try {
      const blob = await rasterizePoster(posterRef.current);
      downloadBlob(blob, `atlens_${poster?.fileName ?? "share"}.png`);
      track("share_action", { method: "poster_download" });
      offerSupport(tSupport("posterSaved"));
    } catch (e) {
      console.error(e);
      toast.error(t("shareFailed"));
    } finally {
      setPosterGenerating(false);
    }
  }, [poster, offerSupport, t, tSupport]);

  const handleShareImage = useCallback(async () => {
    if (!posterRef.current || !poster) {
      return;
    }
    // A cached file must reach navigator.share() with no await before it, inside this tap's activation.
    const cacheKey = `${posterIndex}|${shareUrl}|${poster.fileName}|${poster.imageText}`;
    let file = cachedShareFileRef.current?.key === cacheKey ? cachedShareFileRef.current.file : null;
    setPosterGenerating(true);
    try {
      if (!file) {
        // 1280px is the long-axis threshold of the most aggressive IM compressors.
        const blob = await rasterizePoster(posterRef.current, { maxWidth: 1280 });
        file = new File([blob], `${poster.fileName}.png`, { type: "image/png" });
      }
      const withText = { files: [file], text: poster.imageText };
      const filesOnly = { files: [file] };
      const payload = navigator.canShare?.(withText) ? withText : navigator.canShare?.(filesOnly) ? filesOnly : null;
      const outcome = payload ? await tryNativeShare(payload) : "failed";
      cachedShareFileRef.current = outcome === "activation_expired" ? { key: cacheKey, file } : null;
      if (outcome === "shared") {
        track("share_action", { method: "poster_share" });
      } else if (outcome === "activation_expired") {
        toast(t("shareTapAgain"));
      } else if (outcome === "failed") {
        downloadBlob(file, `atlens_${poster.fileName}.png`);
        track("share_action", { method: "poster_download" });
      }
    } catch (e) {
      console.error(e);
      toast.error(t("shareFailed"));
    } finally {
      setPosterGenerating(false);
    }
  }, [poster, posterIndex, shareUrl, t]);

  const copyUrl = shareUrl ? withSource(shareUrl, "share_copy") : "";

  const linkSection = (
    <div className="flex flex-col gap-3">
      <div className="select-all overflow-x-auto whitespace-nowrap rounded-md bg-zinc-100 px-3 py-2.5 font-mono text-xs leading-relaxed text-zinc-500 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {copyUrl}
      </div>
      <div className="flex gap-2">
        <button
          onClick={handleCopy}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors",
            copied
              ? "bg-green-600 text-white hover:bg-green-700"
              : copyFailed
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-zinc-900 text-zinc-50 hover:bg-zinc-700"
          )}
        >
          {copied ? (
            <><Check className="size-4" />{t("copied")}</>
          ) : copyFailed ? (
            <><Copy className="size-4" />{t("copyFailed")}</>
          ) : (
            <><Copy className="size-4" />{t("copyLink")}</>
          )}
        </button>
        {canNativeShareLink && (
          <button
            onClick={handleNativeShare}
            title={t("nativeShare")}
            className="flex items-center justify-center rounded-lg border border-zinc-200 px-3 py-2.5 text-zinc-700 transition-colors hover:bg-zinc-100"
          >
            <Share2 className="size-4" />
          </button>
        )}
      </div>
    </div>
  );

  const header = (
    <div className="flex flex-col gap-0.5">
      <h2 className="text-base font-semibold text-zinc-900">{heading}</h2>
      {caption && <p className="text-xs leading-relaxed text-zinc-400">{caption}</p>}
      {posters.length > 0 && (
        <p className="text-xs leading-relaxed text-zinc-400">
          {t.rich("reuseNote", {
            link: (chunks) => (
              <Link href={aboutPath("reuse")} className="underline underline-offset-2 transition-colors hover:text-zinc-600">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
    </div>
  );

  const scale = poster ? PREVIEW_W / poster.width : 1;
  // A tall poster scrolls in the preview; a regular one is cropped and fades out.
  const long = poster !== undefined && posterHeight > poster.width * 2;

  const imagePanel = poster && (
    <Tabs.Panel value="image" className="flex flex-col gap-3">
      {posters.length > 1 && (
        <div className="flex gap-1.5">
          {posters.map((p, i) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={p === poster}
              onClick={() => setPosterIndex(i)}
              className={cn(CHIP_BASE_CLS, p === poster ? CHIP_ACTIVE_CLS : CHIP_IDLE_CLS)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          "group relative -mx-4 cursor-zoom-in overflow-x-hidden",
          long ? "overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]" : "overflow-y-hidden",
        )}
        style={{ height: PREVIEW_H }}
        onClick={lightbox.handleOpen}
      >
        <div className="relative mx-auto" style={{ width: PREVIEW_W, height: long ? posterHeight * scale : undefined }}>
          <div
            className="absolute left-0 top-0"
            style={{ width: poster.width, transform: `scale(${scale})`, transformOrigin: "top left", pointerEvents: "none" }}
            aria-hidden="true"
            inert
          >
            <div ref={attachPoster} style={{ width: poster.width }}>
              {poster.content(shareUrl && withSource(shareUrl, "poster"))}
            </div>
          </div>
        </div>
        {!long && (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white to-transparent" />
            <div className="absolute right-2 top-2 rounded-md bg-black/30 p-1 opacity-0 transition-opacity group-hover:opacity-100">
              <Expand className="size-3.5 text-white" />
            </div>
          </>
        )}
      </div>
      {long && (
        <p className="-mt-1 text-xs text-zinc-500">
          {t("longImage")}
        </p>
      )}

      <LightboxDialog {...lightbox} saveHint={device === "in_app" ? t("longPressToSave") : undefined} />

      <div className="flex gap-2">
        {poster.extraActions}
        {device === "in_app" ? (
          <button onClick={lightbox.handleOpen} className={PRIMARY_ACTION_CLS}>
            <Expand className="size-4" />
            {t("posterOpenToSave")}
          </button>
        ) : canNativeShareFile ? (
          <>
            <button
              onClick={handleShareImage}
              disabled={posterGenerating}
              className={PRIMARY_ACTION_CLS}
            >
              {posterGenerating ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
              {t("posterShare")}
            </button>
            <button
              onClick={handleDownload}
              disabled={posterGenerating}
              title={t("posterDownload")}
              aria-label={t("posterDownload")}
              className="flex items-center justify-center rounded-lg border border-zinc-200 px-3 py-2.5 text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40"
            >
              <Download className="size-4" />
            </button>
          </>
        ) : (
          <button
            onClick={handleDownload}
            disabled={posterGenerating}
            className={PRIMARY_ACTION_CLS}
          >
            {posterGenerating ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            {t("posterDownload")}
          </button>
        )}
      </div>
    </Tabs.Panel>
  );

  const activePanel = (
    <div className="flex flex-col gap-4 p-4">
      {header}
      {poster ? (
        <Tabs.Root defaultValue="image" className="flex flex-col gap-4">
          <Tabs.List className={SEGMENTED_LIST_CLS}>
            <Tabs.Indicator className={SEGMENTED_INDICATOR_CLS} />
            <Tabs.Tab value="image" className={SEGMENTED_TAB_CLS}>{t("tabImage")}</Tabs.Tab>
            <Tabs.Tab value="link" className={SEGMENTED_TAB_CLS}>{t("tabLink")}</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="link">{linkSection}</Tabs.Panel>
          {imagePanel}
        </Tabs.Root>
      ) : (
        linkSection
      )}
    </div>
  );

  const triggerLabel = trigger === "section" ? heading : t("button");
  const triggerContent =
    trigger === "fab" ? (
      <Share2 className="size-5" />
    ) : (
      <>
        <Share2 className="size-4" />
        <span className={cn(trigger === "utility" && "max-xs:hidden @max-md:hidden")}>{triggerLabel}</span>
      </>
    );

  return !mounted ? (
    <button
      disabled
      aria-hidden
      className={cn(TRIGGER_CLS[trigger], trigger === "fab" && "cursor-default opacity-0")}
    >
      {triggerContent}
    </button>
  ) : usePopoverLayout ? (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={triggerLabel} className={TRIGGER_CLS[trigger]}>
        {triggerContent}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side={trigger === "fab" ? "top" : "bottom"} align="end" sideOffset={8}>
          <Popover.Popup className="w-96 max-h-[calc(var(--app-height)-80px)] overflow-y-auto origin-(--transform-origin) rounded-xl bg-white shadow-lg ring-1 ring-zinc-200 duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
            {activePanel}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ) : (
    <Drawer.Root open={open} onOpenChange={setOpen} swipeDirection="down">
      <Drawer.Trigger aria-label={triggerLabel} className={TRIGGER_CLS[trigger]}>
        {triggerContent}
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Backdrop className={cn(
          "fixed inset-0",
          DRAWER_BACKDROP_MOTION_CLS,
          lightbox.open ? "bg-transparent" : "bg-black/40"
        )} />
        <Drawer.Viewport>
          <Drawer.Popup className={cn("fixed inset-x-0 bottom-0 max-h-[calc(var(--app-height)*0.85)] flex flex-col rounded-t-2xl bg-white pb-[var(--safe-inset-bottom)] ring-1 ring-zinc-200", DRAWER_POPUP_MOTION_CLS)}>
            <div className="flex shrink-0 touch-none justify-center pb-1 pt-3">
              <div className="h-1 w-10 rounded-full bg-zinc-300" />
            </div>
            <div className="overflow-y-auto pb-8">
              {activePanel}
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
