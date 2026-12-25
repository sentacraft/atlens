"use client";

import { useState } from "react";
import { withSource } from "@/lib/url/source";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowUpRight, Download, Share, Star } from "lucide-react";
import { Tabs } from "@base-ui/react/tabs";
import { ACTION_OUTLINE_CLS, ACTION_PRIMARY_CLS, SEGMENTED_INDICATOR_CLS, SEGMENTED_LIST_CLS, SEGMENTED_TAB_CLS, UTILITY_BTN_CLS } from "@/config/ui-tokens";
import { SITE } from "@/config/site";
import { useIsMobileDevice, useIsWeChatBrowser } from "@/hooks/useViewport";
import { track } from "@/lib/analytics/analytics";
import { shareLink } from "@/lib/share-env";
import { saveImage } from "@/lib/share-image";
import SupporterClaimStrip from "@/components/support/SupporterClaimStrip";
import {
  ALIPAY_QR_SRC,
  alipayLaunchUrl,
  donationChannels,
  KOFI_URL,
  WECHAT_QR_SRC,
  type DonationChannel,
  type SupportDeviceMode,
} from "@/lib/support";
import { cn } from "@/lib/utils";

// Every panel shares one height so switching tabs does not move the rest of the dialog; on a phone
// the panels carry instructions around the code.
const CHANNEL_PANEL_CLS = "flex flex-col items-center justify-center gap-4 text-center outline-none";
const CHANNEL_PANEL_HEIGHT_CLS: Record<SupportDeviceMode, string> = { desktop: "min-h-64", phone: "min-h-72", wechat: "min-h-76" };
const CHANNEL_CTA_CLS = cn(ACTION_PRIMARY_CLS, "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-5 text-sm font-medium");

function useSupportDeviceMode(): SupportDeviceMode {
  const mobile = useIsMobileDevice();
  const wechat = useIsWeChatBrowser();
  if (!mobile) {
    return "desktop";
  }
  return wechat ? "wechat" : "phone";
}
const HELP_BTN_CLS = cn(UTILITY_BTN_CLS, "font-medium text-zinc-600");

function KofiMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M23.881 8.948c-.773-4.085-4.859-4.593-4.859-4.593H.723c-.604 0-.679.798-.679.798s-.082 7.324-.022 11.822c.164 2.424 2.586 2.672 2.586 2.672s8.267-.023 11.966-.049c2.438-.426 2.683-2.566 2.658-3.734 4.352.24 7.422-2.831 6.649-6.916zm-11.062 3.511c-1.246 1.453-4.011 3.976-4.011 3.976s-.121.119-.31.023c-.076-.057-.108-.09-.108-.09-.443-.441-3.368-3.049-4.034-3.954-.709-.965-1.041-2.7-.091-3.71.951-1.01 3.005-1.086 4.363.407 0 0 1.565-1.782 3.468-.963 1.904.82 1.832 3.011.723 4.311zm6.173.478c-.928.116-1.682.028-1.682.028V7.284h1.77s1.971.551 1.971 2.638c0 1.913-.985 2.667-2.059 3.015z"
        fill="#FF5E5B"
      />
    </svg>
  );
}

function AlipayMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M16.076 13.732a19.299 19.299 0 0 0 2.003-5.045h-4.731V6.988h5.795V6.04h-5.795V3.207h-2.365c-.415 0-.415.408-.415.408V6.04H4.707v.948h5.861v1.699H5.729v.948h9.386a16.63 16.63 0 0 1-1.352 3.294c-3.045-1.002-6.295-1.814-8.337-1.314-1.305.321-2.146.893-2.641 1.493-2.267 2.751-.641 6.929 4.147 6.929 2.831 0 5.559-1.574 7.673-4.168C17.758 17.381 24 19.976 24 19.976v.157a3.837 3.837 0 0 1-3.843 3.833H3.845A3.839 3.839 0 0 1 0 20.132V3.868A3.838 3.838 0 0 1 3.845.034h16.312A3.837 3.837 0 0 1 24 3.868v12.409s-.784-.062-4.24-1.216c-.96-.321-2.249-.811-3.684-1.329zm-10.242-.698c-.6.059-1.725.324-2.341.866-1.845 1.604-.741 4.537 2.993 4.537 2.17 0 4.339-1.384 6.042-3.599-2.424-1.179-4.476-2.022-6.694-1.804z"
        fill="#1677FF"
      />
    </svg>
  );
}

function KofiPanel({ mode }: { mode: SupportDeviceMode }) {
  const t = useTranslations("Support");
  return (
    <>
      <KofiMark />
      <p className="text-sm text-zinc-500">{t("kofiBody")}</p>
      <a
        href={KOFI_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track("support_channel", { channel: "kofi", action: "clicked", device: mode })}
        className={CHANNEL_CTA_CLS}
      >
        {t("kofiButton")}
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </a>
    </>
  );
}

function AlipayPanel({ mode }: { mode: SupportDeviceMode }) {
  const t = useTranslations("Support");
  const trackClick = () => track("support_channel", { channel: "alipay", action: "clicked", device: mode });
  if (mode === "phone") {
    return (
      <>
        <AlipayMark />
        <a
          href={alipayLaunchUrl()}
          onClick={trackClick}
          className={CHANNEL_CTA_CLS}
        >
          {t("alipayLaunchButton")}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
        {/* A page cannot tell whether the app opened, so the code stays at hand. */}
        <div className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-left">
          <Image
            src={ALIPAY_QR_SRC}
            alt={t("alipayQrAlt")}
            width={523}
            height={720}
            sizes="54px"
            className="h-18 w-auto shrink-0 rounded-lg border border-zinc-200"
          />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
            <p className="text-[11px] leading-snug text-zinc-500">{t("alipayFallbackHint")}</p>
            <button
              type="button"
              onClick={() => {
                trackClick();
                saveImage(ALIPAY_QR_SRC, "atlens-alipay.png").catch(() => toast.error(t("saveFailed")));
              }}
              className={cn(ACTION_OUTLINE_CLS, "h-7 gap-1 rounded-full px-2.5 text-xs")}
            >
              <Download className="size-3.5" aria-hidden="true" />
              {t("alipaySave")}
            </button>
          </div>
        </div>
      </>
    );
  }
  const image = (
    <Image
      src={ALIPAY_QR_SRC}
      alt={t("alipayQrAlt")}
      width={523}
      height={720}
      sizes={mode === "wechat" ? "168px" : "176px"}
      className="h-auto w-full rounded-xl border border-zinc-200"
    />
  );
  if (mode === "wechat") {
    return (
      <>
        <div className="w-42">{image}</div>
        <p className="rounded-xl bg-zinc-100 px-3 py-1.5 text-[13px] leading-5 text-zinc-700">{t("alipayWechatHint")}</p>
      </>
    );
  }
  return (
    <div className="w-44">
      <a href={ALIPAY_QR_SRC} target="_blank" rel="noopener" aria-label={t("alipayEnlarge")} onClick={trackClick} className="block">
        {image}
      </a>
    </div>
  );
}

function WechatPanel({ mode }: { mode: SupportDeviceMode }) {
  const t = useTranslations("Support");
  const image = (
    <Image
      src={WECHAT_QR_SRC}
      alt={t("wechatQrAlt")}
      width={720}
      height={720}
      sizes="240px"
      className="h-auto w-full rounded-lg"
    />
  );
  if (mode === "wechat") {
    return (
      <>
        <div className="w-58">{image}</div>
        <p className="rounded-full bg-zinc-100 px-3 py-1.5 text-[13px] leading-5 text-zinc-700">{t("wechatPressHint")}</p>
      </>
    );
  }
  const enlarge = (
    <a
      href={WECHAT_QR_SRC}
      target="_blank"
      rel="noopener"
      aria-label={t("wechatEnlarge")}
      onClick={() => track("support_channel", { channel: "wechat", action: "clicked", device: mode })}
      className="block"
    >
      {image}
    </a>
  );
  if (mode === "desktop") {
    return <div className="w-60">{enlarge}</div>;
  }
  return (
    <>
      <div className="relative w-58">
        {enlarge}
        <button
          type="button"
          onClick={() => {
            track("support_channel", { channel: "wechat", action: "clicked", device: mode });
            saveImage(WECHAT_QR_SRC, "atlens-wechat.jpg").catch(() => toast.error(t("saveFailed")));
          }}
          className={cn(ACTION_OUTLINE_CLS, "absolute -right-2.5 -bottom-2.5 h-8 gap-1 rounded-full px-3 text-[13px] shadow-md")}
        >
          <Download className="size-3.5" aria-hidden="true" />
          {t("wechatSave")}
        </button>
      </div>
      <p className="text-xs text-zinc-500">{t("wechatSaveHint")}</p>
    </>
  );
}

const CHANNEL_PANELS: Record<DonationChannel, (props: { mode: SupportDeviceMode }) => React.ReactNode> = {
  alipay: AlipayPanel,
  kofi: KofiPanel,
  wechat: WechatPanel,
};

async function shareSite(url: string, text: string, copiedLabel: string) {
  const result = await shareLink({ url, text });
  if (result === "aborted") {
    return;
  }
  if (result === "copy_failed") {
    toast(url);
    return;
  }
  if (result === "copied") {
    toast(copiedLabel);
  }
  track("share_action", { method: "site_link" });
}

/** The ways to support Atlens: a tab per tipping channel, this visitor's likeliest first and open, then free ways to help. */
export default function SupportPanel({ placement, className }: { placement: "dialog" | "about"; className?: string }) {
  const t = useTranslations("Support");
  const locale = useLocale();
  const mode = useSupportDeviceMode();
  const channels = donationChannels(locale, mode);
  // Until a tab is picked, follow the first channel: it changes when hydration learns the device.
  const [pickedChannel, setPickedChannel] = useState<DonationChannel | null>(null);
  const activeChannel = pickedChannel ?? channels[0];
  const channelLabels: Record<DonationChannel, string> = { alipay: t("alipayTitle"), wechat: t("wechatTitle"), kofi: "Ko-fi" };
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <p className="text-sm leading-relaxed text-zinc-500">{t("body")}</p>
      <Tabs.Root
        className="flex flex-col gap-4"
        value={activeChannel}
        onValueChange={(channel: DonationChannel) => {
          setPickedChannel(channel);
          track("support_channel", { channel, action: "switched", device: mode });
        }}
      >
        <Tabs.List className={SEGMENTED_LIST_CLS}>
          <Tabs.Indicator className={SEGMENTED_INDICATOR_CLS} />
          {channels.map((channel) => (
            <Tabs.Tab key={channel} value={channel} className={cn(SEGMENTED_TAB_CLS, "whitespace-nowrap max-sm:px-2 max-sm:text-[13px]")}>
              {channelLabels[channel]}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {channels.map((channel) => {
          const Panel = CHANNEL_PANELS[channel];
          return (
            <Tabs.Panel key={channel} value={channel} className={cn(CHANNEL_PANEL_CLS, CHANNEL_PANEL_HEIGHT_CLS[mode])}>
              <Panel mode={mode} />
            </Tabs.Panel>
          );
        })}
      </Tabs.Root>
      {placement === "dialog" && (
        <div className="border-y border-zinc-100 py-3">
          <SupporterClaimStrip
            source="dialog"
            channel={activeChannel}
            prompt={<p className="text-[13px] leading-[19px] text-zinc-600">{t("claimPrompt")}</p>}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-zinc-500">{t("otherWays")}</span>
        <div className="flex items-center gap-1">
          <a href={SITE.repoUrl} target="_blank" rel="noopener noreferrer" className={HELP_BTN_CLS}>
            <Star className="size-3.5" aria-hidden="true" />
            {t("star")}
          </a>
          <button
            type="button"
            onClick={() => shareSite(withSource(`${SITE.url}/${locale}`, "site_link"), t("shareText"), t("linkCopied"))}
            className={HELP_BTN_CLS}
          >
            <Share className="size-3.5" aria-hidden="true" />
            {t("share")}
          </button>
        </div>
      </div>
    </div>
  );
}
