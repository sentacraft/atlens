"use client";

import { useTranslations } from "next-intl";
import { Heart } from "lucide-react";
import { useSupportDialog } from "@/context/SupportDialogProvider";
import { ACTION_PRIMARY_CLS, SUPPORT_HEART_CLS } from "@/config/ui-tokens";
import type { SupportEntry } from "@/lib/support";
import { cn } from "@/lib/utils";

/** An in-page ask for support: a headline, why, and the button that opens the support dialog. */
export default function SupportPitch({
  title,
  body,
  entry,
  footer,
  className,
}: {
  title: string;
  body: string;
  entry: SupportEntry;
  footer?: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations("Support");
  const openSupport = useSupportDialog();
  return (
    <div className={cn("flex flex-col items-start gap-2.5 text-left", className)}>
      <div className="flex items-start gap-2 text-sm font-semibold text-zinc-900">
        <Heart className={cn("mt-0.5 size-4 shrink-0", SUPPORT_HEART_CLS)} aria-hidden="true" />
        <p>{title}</p>
      </div>
      <p className="max-w-2xl text-[13px] leading-relaxed text-zinc-600">{body}</p>
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2.5 sm:w-auto">
        <button
          type="button"
          onClick={() => openSupport(entry)}
          className={cn(ACTION_PRIMARY_CLS, "inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-[13px] font-medium max-sm:h-10 max-sm:w-full")}
        >
          {t("revisitSupport")}
        </button>
        {footer}
      </div>
    </div>
  );
}
