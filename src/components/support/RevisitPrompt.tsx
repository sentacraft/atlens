"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Heart, X } from "lucide-react";
import { usePathname } from "@/i18n/navigation";
import { useSupportDialog } from "@/context/SupportDialogProvider";
import { ACTION_PRIMARY_CLS, ACTION_QUIET_CLS, ICON_CLOSE_BTN_CLS, SUPPORT_HEART_CLS } from "@/config/ui-tokens";
import { Z } from "@/config/ui";
import { track } from "@/lib/analytics/analytics";
import { accountUser, authClient } from "@/lib/auth-client";
import { patchUserSettings, userSettingsQuery } from "@/lib/me/settings-client";
import {
  accountSilencesPrompt,
  adoptAccountResponse,
  browserPromptStore,
  canShowProactivePrompt,
  COMPARE_STAY_MS,
  deepBrowseDue,
  finishFloatingPrompt,
  isComparePath,
  lensDetailIdFromPath,
  recordLensView,
  recordProactiveShown,
  recordVisit,
  revisitPromptDone,
  revisitPromptDue,
  sessionStoragePromptStore,
  type PromptAction,
} from "@/lib/support-prompts";
import { cn } from "@/lib/utils";

const SHOW_AFTER_MS = 4000;
const DEEP_BROWSE_SETTLE_MS = 1500;

const TITLE_KEYS = { revisit: "revisitTitle", deep_browse: "deepBrowseTitle" } as const;

type FloatingPrompt = keyof typeof TITLE_KEYS;

/**
 * The floating support card: for a visitor on their second day of visits within 30 days, or one
 * looking closely at lenses (several lens pages, or a stay on a comparison). Visits count per
 * browser; an account also remembers the card was finished, across devices.
 */
export default function RevisitPrompt() {
  const t = useTranslations("Support");
  const openSupport = useSupportDialog();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const account = accountUser(session);
  const settings = useQuery({ ...userSettingsQuery(account?.id ?? ""), enabled: Boolean(account) });
  const [trigger, setTrigger] = useState<FloatingPrompt | null>(null);
  const [finished, setFinished] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  async function markAccountDone(userId: string) {
    try {
      queryClient.setQueryData(userSettingsQuery(userId).queryKey, await patchUserSettings({ supportPromptResponded: true }));
    } catch {
      // This browser still remembers; the account catches up on the next visit.
    }
  }

  // The first reason to ask wins; later ones leave the card as it is.
  const offer = useEffectEvent((prompt: FloatingPrompt) => {
    if (canShowProactivePrompt(browserPromptStore())) {
      setTrigger((current) => current ?? prompt);
    }
  });

  useEffect(() => {
    const store = browserPromptStore();
    recordVisit(store);
    if (!revisitPromptDue(store)) {
      return;
    }
    const timer = window.setTimeout(() => offer("revisit"), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const lensId = lensDetailIdFromPath(pathname);
    let delay: number;
    if (lensId) {
      const visit = sessionStoragePromptStore();
      recordLensView(visit, lensId);
      if (!deepBrowseDue(visit)) {
        return;
      }
      delay = DEEP_BROWSE_SETTLE_MS;
    } else if (isComparePath(pathname)) {
      delay = COMPARE_STAY_MS;
    } else {
      return;
    }
    const timer = window.setTimeout(() => offer("deep_browse"), delay);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  const accountRespondedAt = settings.data?.supportPromptRespondedAt;
  useEffect(() => {
    if (!account || accountRespondedAt === undefined) {
      return;
    }
    const store = browserPromptStore();
    if (accountRespondedAt !== null) {
      adoptAccountResponse(store, accountRespondedAt);
    }
    if (!accountSilencesPrompt(accountRespondedAt) && revisitPromptDone(store)) {
      void markAccountDone(account.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once the account's record is known
  }, [account?.id, accountRespondedAt]);

  const accountAllows = !account || (accountRespondedAt !== undefined && !accountSilencesPrompt(accountRespondedAt));
  const visible = trigger !== null && !finished && !sessionPending && accountAllows;

  useEffect(() => {
    if (visible && trigger) {
      recordProactiveShown(browserPromptStore());
      track("support_prompt", { prompt: trigger, action: "shown" });
    }
  }, [visible, trigger]);

  // Lifts the back-to-top button above the card, which sits in the same corner.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!visible || !card) {
      return;
    }
    const root = document.documentElement.style;
    const place = () => root.setProperty("--revisit-prompt-top", `${window.innerHeight - card.getBoundingClientRect().top + 12}px`);
    place();
    const observer = new ResizeObserver(place);
    observer.observe(card);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      root.removeProperty("--revisit-prompt-top");
    };
  }, [visible]);

  if (!visible || !trigger) {
    return null;
  }

  const finish = (action: PromptAction) => {
    finishFloatingPrompt(browserPromptStore(), action);
    if (account) {
      void markAccountDone(account.id);
    }
    track("support_prompt", { prompt: trigger, action });
    setFinished(true);
    if (action === "opened") {
      openSupport(trigger);
    }
  };

  return (
    <section
      ref={cardRef}
      aria-labelledby="revisit-prompt-title"
      className={cn(
        "fixed flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-lg",
        "inset-x-3 bottom-[calc(var(--compare-bar-height,0px)+var(--page-bottom-inset)+0.75rem)]",
        "sm:inset-x-auto sm:right-[calc(var(--iris-panel-width,0px)+1.5rem)] sm:bottom-[calc(var(--compare-bar-height,0px)+1.5rem)] sm:w-90",
        "animate-in fade-in-0 slide-in-from-bottom-2 duration-300 motion-reduce:animate-none",
        Z.fixed,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="hidden size-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 sm:inline-flex">
          <Heart className={cn("size-4", SUPPORT_HEART_CLS)} aria-hidden="true" />
        </span>
        <div className="flex flex-1 flex-col gap-1">
          <h2 id="revisit-prompt-title" className="text-sm font-semibold text-zinc-900">
            {t(TITLE_KEYS[trigger])}
          </h2>
          <p className="text-[13px] leading-relaxed text-zinc-500">{t("revisitBody")}</p>
        </div>
        <button
          type="button"
          aria-label={t("close")}
          onClick={() => finish("dismissed")}
          className={cn(ICON_CLOSE_BTN_CLS, "-mr-2 -mt-2 size-10 sm:size-8")}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <button type="button" onClick={() => finish("dismissed")} className={cn(ACTION_QUIET_CLS, "max-sm:h-11 max-sm:border max-sm:border-zinc-200")}>
          {t("revisitLater")}
        </button>
        <button
          type="button"
          onClick={() => finish("opened")}
          className={cn(ACTION_PRIMARY_CLS, "h-9 rounded-lg px-3.5 text-sm font-medium max-sm:h-11")}
        >
          {t("revisitSupport")}
        </button>
      </div>
    </section>
  );
}
