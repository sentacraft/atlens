"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Heart } from "lucide-react";
import { ACTION_OUTLINE_CLS, ACTION_PRIMARY_CLS, SUPPORT_HEART_CLS } from "@/config/ui-tokens";
import { track } from "@/lib/analytics/analytics";
import type { DonationChannel } from "@/lib/support";
import { submitSupporterClaim } from "@/lib/supporter-claim-client";
import {
  MAX_SUPPORTER_NAME_LENGTH,
  supporterClaimSchema,
  type SupporterClaimSource,
} from "@/lib/supporter-claim-contract";
import { browserPromptStore, markSupportClaimed } from "@/lib/support-prompts";
import { cn } from "@/lib/utils";

type ClaimPhase = "idle" | "editing" | "done";

/** Inline three-state supporter name-claim strip shared by the support dialog and About page. */
export default function SupporterClaimStrip({
  source,
  channel,
  prompt,
  className,
}: {
  source: SupporterClaimSource;
  channel?: DonationChannel;
  prompt: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations("Support");
  const [phase, setPhase] = useState<ClaimPhase>("idle");
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (phase === "editing") {
      inputRef.current?.focus();
    }
  }, [phase]);

  function errorMessage(code: string): string {
    switch (code) {
      case "empty_name":
        return t("claimEmpty");
      case "name_too_long":
        return t("claimTooLong");
      case "name_contains_link":
        return t("claimNoLinks");
      case "rate_limited":
        return t("claimRateLimited");
      default:
        return t("claimFailed");
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const payload = {
      name,
      source,
      ...(channel ? { channel } : {}),
      ...(website ? { website } : {}),
    };
    const parsed = supporterClaimSchema.safeParse(payload);
    if (!parsed.success) {
      setError(errorMessage(parsed.error.issues[0].message));
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await submitSupporterClaim(payload);
      markSupportClaimed(browserPromptStore());
      track("supporter_claim", { source, ...(channel ? { channel } : {}) });
      setPhase("done");
    } catch (err) {
      const code = err instanceof Error ? err.message : "request_failed";
      setError(errorMessage(code));
    } finally {
      setSubmitting(false);
    }
  }

  if (phase === "done") {
    return (
      <div className={cn("flex min-h-9 items-center gap-2 text-[13px] leading-5 text-zinc-800 max-sm:min-h-10", className)}>
        <Heart className={cn("size-4 shrink-0 fill-current", SUPPORT_HEART_CLS)} aria-hidden="true" />
        <span>{t("claimDone")}</span>
      </div>
    );
  }

  if (phase === "editing") {
    return (
      <form onSubmit={handleSubmit} className={cn("flex w-full flex-col gap-1.5", className)} noValidate>
        <div className="flex w-full items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) {
                setError(null);
              }
            }}
            maxLength={MAX_SUPPORTER_NAME_LENGTH}
            placeholder={t("claimPlaceholder")}
            aria-label={t("claimPlaceholder")}
            aria-invalid={error ? true : undefined}
            disabled={submitting}
            className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-[13.5px] text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50 max-sm:h-10"
          />
          <input
            type="text"
            name="website"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="sr-only"
          />
          <button
            type="submit"
            disabled={submitting || name.trim().length === 0}
            className={cn(
              ACTION_PRIMARY_CLS,
              "inline-flex h-9 shrink-0 items-center justify-center rounded-lg px-3.5 text-[13.5px] font-medium whitespace-nowrap max-sm:h-10 max-sm:px-4",
            )}
          >
            {submitting ? t("claimSubmitting") : t("claimSubmit")}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}
      </form>
    );
  }

  return (
    <div className={cn("flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-2 max-sm:min-h-10", className)}>
      {prompt}
      <button
        type="button"
        onClick={() => setPhase("editing")}
        className={cn(ACTION_OUTLINE_CLS, "h-8 shrink-0 border-zinc-300 px-3 text-[13px] text-zinc-900 whitespace-nowrap")}
      >
        {t("claimOpen")}
      </button>
    </div>
  );
}
