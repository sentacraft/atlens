"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Heart, X } from "lucide-react";
import { useSupportDialog } from "@/context/SupportDialogProvider";
import { ACTION_PRIMARY_CLS, ICON_CLOSE_BTN_CLS, SUPPORT_HEART_CLS } from "@/config/ui-tokens";
import { track } from "@/lib/analytics/analytics";
import { browserPromptStore, claimPrompt, recordSupportAction, type PromptAction } from "@/lib/support-prompts";
import { cn } from "@/lib/utils";

/**
 * The support card for a conversation that has run a few turns, or null when there is none to show.
 * The caller holds it, so once claimed it follows the newest answer until closed or followed.
 */
export function useIrisTurnsSupport(eligible: boolean): ReactNode {
  const t = useTranslations("Support");
  const openSupport = useSupportDialog();
  const [state, setState] = useState<"unclaimed" | "shown" | "finished">("unclaimed");

  useEffect(() => {
    if (eligible && state === "unclaimed" && claimPrompt(browserPromptStore(), "iris_turns")) {
      setState("shown");
      track("support_prompt", { prompt: "iris_turns", action: "shown" });
    }
  }, [eligible, state]);

  if (!eligible || state !== "shown") {
    return null;
  }

  const finish = (action: PromptAction) => {
    recordSupportAction(browserPromptStore(), action);
    track("support_prompt", { prompt: "iris_turns", action });
    setState("finished");
    if (action === "opened") {
      openSupport("iris_turns");
    }
  };

  return (
    <div className="mt-1 flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
      <Heart className={cn("mt-0.5 size-4 shrink-0", SUPPORT_HEART_CLS)} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <p className="text-[12.5px] leading-relaxed text-zinc-700">{t("irisTurnsBody")}</p>
        <button
          type="button"
          onClick={() => finish("opened")}
          className={cn(ACTION_PRIMARY_CLS, "inline-flex h-7 items-center rounded-lg px-3 text-xs font-medium")}
        >
          {t("revisitSupport")}
        </button>
      </div>
      <button type="button" aria-label={t("close")} onClick={() => finish("dismissed")} className={cn(ICON_CLOSE_BTN_CLS, "size-6")}>
        <X className="size-3.5" />
      </button>
    </div>
  );
}
