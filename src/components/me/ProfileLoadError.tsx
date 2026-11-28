"use client";

import { useTranslations } from "next-intl";
import { ACTION_OUTLINE_CLS } from "@/config/ui-tokens";

export default function ProfileLoadError({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("Profile");
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-zinc-200 px-4 py-5 text-center text-sm text-zinc-600">
      <p role="alert">{message}</p>
      <button type="button" onClick={onRetry} disabled={retrying} className={ACTION_OUTLINE_CLS}>
        {t("retry")}
      </button>
    </div>
  );
}
