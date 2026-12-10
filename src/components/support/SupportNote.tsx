"use client";

import { useTranslations } from "next-intl";
import SupportPitch from "@/components/support/SupportPitch";
import { cn } from "@/lib/utils";

/** The card that closes a lens, brand, collection, chart or compare page. */
export default function SupportNote({ className }: { className?: string }) {
  const t = useTranslations("Support");
  return (
    <SupportPitch
      entry="page_end"
      title={t("pageEndTitle")}
      body={t("pageEndBody")}
      className={cn("rounded-2xl border border-zinc-200 bg-white px-5 py-4", className)}
    />
  );
}
