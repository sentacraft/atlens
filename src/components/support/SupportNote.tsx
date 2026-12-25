"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import SupportPitch from "@/components/support/SupportPitch";
import { TEXT_LINK_CLS } from "@/config/ui-tokens";
import { Link } from "@/i18n/navigation";
import { getSupporterCredits } from "@/lib/supporters";
import { aboutPath } from "@/lib/url/routes";
import { cn } from "@/lib/utils";

/** The card that closes a lens, brand, collection, chart or compare page. */
export default function SupportNote({ className }: { className?: string }) {
  const t = useTranslations("Support");
  const credits = getSupporterCredits();
  const footer = credits.hasPublicNames ? (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-zinc-500">
      <span>{t("noteCredit", { count: credits.totalCount })}</span>
      <span className="text-zinc-300" aria-hidden="true">·</span>
      <Link
        href={aboutPath("supporters")}
        className={cn(TEXT_LINK_CLS, "inline-flex items-center gap-1")}
      >
        {t("viewCredits")}
        <ArrowRight className="size-3" aria-hidden="true" />
      </Link>
    </div>
  ) : undefined;

  return (
    <SupportPitch
      entry="page_end"
      title={t("pageEndTitle")}
      body={t("pageEndBody")}
      footer={footer}
      className={cn("rounded-2xl border border-zinc-200 bg-white px-5 py-4", className)}
    />
  );
}
