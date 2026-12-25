"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Heart, X } from "lucide-react";
import { ACTION_OUTLINE_CLS, ACTION_PRIMARY_CLS, ICON_NAV_BTN_CLS, SUPPORT_HEART_CLS, TEXT_LINK_CLS } from "@/config/ui-tokens";
import { track } from "@/lib/analytics/analytics";
import type { DonationChannel } from "@/lib/support";
import { submitSupporterClaim } from "@/lib/supporter-claim-client";
import { MAX_SUPPORTER_NAME_LENGTH, supporterClaimSchema } from "@/lib/supporter-claim-contract";
import { browserPromptStore, markSupportClaimed } from "@/lib/support-prompts";
import { cn } from "@/lib/utils";

type ClaimPhase = "idle" | "editing" | "done";

type SupporterClaimStripProps =
  | {
      variant: "dialog";
      channel: DonationChannel;
      className?: string;
    }
  | {
      variant: "about";
      hasPublicNames: boolean;
      unlistedCount: number;
      className?: string;
    };

/** Inline three-state supporter name-claim strip shared by the support dialog and About page. */
export default function SupporterClaimStrip(props: SupporterClaimStripProps) {
  const { variant, className } = props;
  const channel = variant === "dialog" ? props.channel : undefined;
  const t = useTranslations("Support");
  const tAbout = useTranslations("About");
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
      source: variant,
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
      track("supporter_claim", { source: variant, ...(channel ? { channel } : {}) });
      setPhase("done");
    } catch (err) {
      const code = err instanceof Error ? err.message : "request_failed";
      setError(errorMessage(code));
    } finally {
      setSubmitting(false);
    }
  }

  function cancelEditing() {
    setError(null);
    setPhase("idle");
  }

  const formElement = (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-1.5" noValidate>
      <div className="flex w-full items-center gap-1.5 sm:gap-2">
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
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              cancelEditing();
            }
          }}
          maxLength={MAX_SUPPORTER_NAME_LENGTH}
          placeholder={t("claimPlaceholder")}
          aria-label={t("claimPlaceholder")}
          aria-invalid={error ? true : undefined}
          disabled={submitting}
          className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-[13.5px] text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50 max-sm:h-10 max-sm:px-2.5"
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
            "inline-flex h-9 shrink-0 items-center justify-center rounded-lg px-3.5 text-[13.5px] font-medium whitespace-nowrap max-sm:h-10 max-sm:px-3 max-sm:text-[13px]",
          )}
        >
          {submitting ? t("claimSubmitting") : t("claimSubmit")}
        </button>
        <button
          type="button"
          onClick={cancelEditing}
          disabled={submitting}
          aria-label={t("close")}
          className={cn(ICON_NAV_BTN_CLS, "size-8 text-zinc-400 hover:text-zinc-700 disabled:opacity-40")}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </form>
  );

  if (variant === "about") {
    const richValues = {
      count: props.unlistedCount,
      strong: (chunks: React.ReactNode) => <strong className="font-semibold text-zinc-800">{chunks}</strong>,
      claim: (chunks: React.ReactNode) => (
        <button
          type="button"
          onClick={() => (phase === "editing" ? cancelEditing() : setPhase("editing"))}
          aria-expanded={phase === "editing"}
          className={cn(TEXT_LINK_CLS, "cursor-pointer font-medium text-zinc-800 decoration-zinc-400 hover:text-zinc-950")}
        >
          {chunks}
        </button>
      ),
    };
    const key =
      props.hasPublicNames && props.unlistedCount > 0
        ? "supportersUnlisted"
        : !props.hasPublicNames && props.unlistedCount > 0
          ? "supportersColdStart"
          : "supportersPastPrompt";
    return (
      <div className={cn("flex flex-col gap-2.5", className)}>
        <div className="flex min-h-9 items-center max-sm:min-h-10">
          <div className="flex items-start gap-2 text-[13px] leading-relaxed text-zinc-600">
            <Heart className={cn("mt-[3.5px] size-3.5 shrink-0 fill-current", SUPPORT_HEART_CLS)} aria-hidden="true" />
            <p>{tAbout.rich(key, richValues)}</p>
          </div>
        </div>
        {phase === "editing" && formElement}
        {phase === "done" && (
          <div className="flex items-center gap-1.5 text-[13px] leading-5 text-zinc-800">
            <Check className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{t("claimDone")}</span>
          </div>
        )}
      </div>
    );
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
    return <div className={cn("w-full", className)}>{formElement}</div>;
  }

  return (
    <div className={cn("flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-2 max-sm:min-h-10", className)}>
      <p className="text-[13px] leading-[19px] text-zinc-600">{t("claimPrompt")}</p>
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
