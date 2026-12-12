"use client";

import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, CircleCheck, Clock, Info, MessagesSquare, type LucideProps } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Fragment, useMemo } from "react";
import { SourceList, SourceNumber, useSourceFacts } from "@/components/askiris/ReviewSources";
import SupportPitch from "@/components/support/SupportPitch";
import {
  ANCHORED_SECTION_CLS,
  MENU_POPUP_CLS,
  REVIEW_NEGATIVE_CLS,
  REVIEW_POSITIVE_CLS,
  REVIEW_VERDICT_CHIP_CLS,
} from "@/config/ui-tokens";
import { numberSources, sourceHref, type Citations } from "@/lib/askiris/review-citations";
import { lensReviewsQuery } from "@/lib/lens/reviews-client";
import { layoutReviews, type ReviewAspectBlock, type ReviewClaimView } from "@/lib/lens/reviews-view";
import { cn } from "@/lib/utils";

// A ring with its right half filled, drawn like the Lucide circles beside it; Lucide's Contrast nests a second ring.
function HalfFilledCircle(props: LucideProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" />
    </svg>
  );
}

const POLARITY_ICON = {
  positive: { Icon: CircleCheck, cls: REVIEW_POSITIVE_CLS },
  negative: { Icon: CircleAlert, cls: REVIEW_NEGATIVE_CLS },
  mixed: { Icon: HalfFilledCircle, cls: "text-zinc-500" },
} as const;

const POLARITY_LEGEND: readonly ReviewClaimView["polarity"][] = ["positive", "negative", "mixed"];

function PolarityLegend() {
  const t = useTranslations("LensReviews.findings");
  return (
    <div aria-hidden className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 leading-[18px] sm:gap-x-3.5">
      {POLARITY_LEGEND.map((polarity) => {
        const { Icon, cls } = POLARITY_ICON[polarity];
        return (
          <span key={polarity} className="inline-flex items-center gap-1.5">
            <Icon className={cn("size-3 shrink-0", cls)} />
            {t(`polarity.${polarity}`)}
          </span>
        );
      })}
    </div>
  );
}

const QUIET_TRIGGER_CLS =
  "text-left text-xs leading-[18px] whitespace-nowrap text-zinc-500 underline decoration-zinc-300 decoration-dotted underline-offset-[3px] outline-none hover:text-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400";

function PolarityIcon({ polarity, className }: { polarity: ReviewClaimView["polarity"]; className?: string }) {
  const t = useTranslations("LensReviews.findings");
  const { Icon, cls } = POLARITY_ICON[polarity];
  return <Icon role="img" aria-label={t(`polarity.${polarity}`)} className={cn("size-4 shrink-0", cls, className)} />;
}

/** Sites a finding's button names before it falls back to "+N"; more would wrap on a phone. */
const NAMED_SITES = 2;

/** Who is behind a finding: its sites by name, as a reader who knows them wants them, else the review count. */
function useSourceNames(reviewCount: number, cited: { source: { site: string } }[]): string {
  const t = useTranslations("LensReviews.findings");
  const sites = [...new Set(cited.map(({ source }) => source.site))];
  if (sites.length === 0) {
    return t("reviewCount", { count: reviewCount });
  }
  if (sites.length <= NAMED_SITES) {
    return sites.join(" · ");
  }
  return t("namedMore", { names: sites.slice(0, NAMED_SITES).join(" · "), count: String(sites.length - NAMED_SITES) });
}

/** The sites behind a statement after it, named; it opens the list of those reviews. */
function SourceButton({
  ids,
  reviewCount,
  aspect,
  citations,
  className,
}: {
  ids: string[];
  reviewCount: number;
  aspect: ReviewClaimView["aspect"];
  citations: Citations;
  className?: string;
}) {
  const t = useTranslations("LensReviews.findings");
  const facts = useSourceFacts();
  const cited = ids.map((id) => citations.byKey.get(id)).filter((entry) => entry !== undefined);
  const names = useSourceNames(reviewCount, cited);
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={t("reviewSources", { count: reviewCount, aspect: t(`aspects.${aspect}`) })}
        className={cn(QUIET_TRIGGER_CLS, className)}
      >
        {names}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={12}>
          <Popover.Popup className={cn(MENU_POPUP_CLS, "w-72")}>
            <ul>
              {cited.map(({ key, number, source }) => {
                const href = sourceHref(source);
                const { when, how, bodies } = facts(source);
                const body = (
                  <>
                    <SourceNumber number={number} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium text-zinc-900">{source.site}</span>
                      <span className="text-xs text-zinc-500">{[when, how, bodies].filter(Boolean).join(" · ")}</span>
                    </span>
                    {href ? <ArrowUpRight className="mt-0.5 size-3 shrink-0 text-zinc-400" aria-hidden /> : null}
                  </>
                );
                return (
                  <li key={key}>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-start gap-2.5 px-3 py-2 text-[13px] hover:bg-zinc-50">
                        {body}
                      </a>
                    ) : (
                      <span className="flex min-h-11 items-start gap-2.5 px-3 py-2 text-[13px]">{body}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ReviewsButton({ claim, citations, className }: { claim: ReviewClaimView; citations: Citations; className?: string }) {
  return <SourceButton ids={claim.sources} reviewCount={claim.reviewCount} aspect={claim.aspect} citations={citations} className={className} />;
}

/** Top bar of the card: how many reviews it draws on, and a pill that opens how they were chosen and checked. */
function ReviewSourceBar({ count }: { count: number }) {
  const t = useTranslations("LensReviews.findings");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-600 sm:px-6">
      <span>{count > 0 ? t("sourceMeta", { count }) : t("sourceMetaFallback")}</span>
      <Popover.Root>
        <Popover.Trigger className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-zinc-100 px-2.5 text-[11px] font-medium text-zinc-600 outline-none transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400">
          {t("sourceNoteTrigger")}
          <Info className="size-3.5 shrink-0 text-zinc-400" aria-hidden />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={12}>
            <Popover.Popup className={cn(MENU_POPUP_CLS, "max-w-72 px-3 py-2 text-xs leading-relaxed text-zinc-700")}>
              {t("sourceNoteBody")}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** The lens's overall verdict, a tinted band atop the card: which way reviewers lean, then the verdict itself. */
function OverallVerdict({ claim, citations }: { claim: ReviewClaimView; citations: Citations }) {
  const t = useTranslations("LensReviews.findings");
  const disputed = claim.agreement === "conflict";
  const Icon = disputed ? MessagesSquare : POLARITY_ICON[claim.polarity].Icon;
  return (
    <div className="grid grid-cols-1 gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-3.5 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-2 sm:col-start-1 sm:row-start-1">
        <span className="text-[13px] font-semibold text-zinc-900">{t("summary")}</span>
        <span className={cn("inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-xs font-medium", REVIEW_VERDICT_CHIP_CLS[disputed ? "mixed" : claim.polarity])}>
          <Icon className="size-3 shrink-0" aria-hidden />
          {disputed ? t("conflict") : t(`verdict.${claim.polarity}`)}
        </span>
      </div>
      <p className="text-[15.5px] leading-relaxed font-medium text-zinc-900 sm:col-span-2 sm:row-start-2 sm:text-base">{claim.text}</p>
      <p className="text-xs text-zinc-500 sm:col-start-2 sm:row-start-1">
        {t.rich("overallFrom", { reviews: () => <ReviewsButton claim={claim} citations={citations} /> })}
      </p>
    </div>
  );
}

/** A clock after a finding whose sources may not hold on current bodies; it opens the reason in one sentence. */
function StaleHint({ claim }: { claim: ReviewClaimView }) {
  const t = useTranslations("LensReviews.findings");
  const format = useFormatter();
  if (claim.staleness.length === 0 && !claim.otherMount) {
    return null;
  }
  const causes = [...claim.staleness.map((reason) => t(`staleCause.${reason}`)), ...(claim.otherMount ? [t("staleCause.other_mount")] : [])];
  const note = t("staleNote", { causes: format.list(causes, { type: "disjunction" }) });
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={note}
        className="relative inline-flex text-zinc-400 outline-none after:absolute after:-inset-x-1 after:-inset-y-2 hover:text-zinc-600 focus-visible:ring-2 focus-visible:ring-zinc-400"
      >
        <Clock className="size-3.5" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="center" sideOffset={6} collisionPadding={12}>
          <Popover.Popup className={cn(MENU_POPUP_CLS, "max-w-64 px-3 py-2 text-xs leading-relaxed text-zinc-700")}>{note}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Aspects whose names a general reader may not know; their label opens a one-line explanation. */
const HINTED_ASPECTS = ["field_curvature", "coma", "astigmatism", "focus_shift", "focus_breathing"] as const;
type HintedAspect = (typeof HINTED_ASPECTS)[number];
const isHinted = (aspect: ReviewClaimView["aspect"]): aspect is HintedAspect => (HINTED_ASPECTS as readonly string[]).includes(aspect);

const ASPECT_LABEL_CLS = "justify-self-start text-[13.5px] leading-5 font-semibold text-zinc-900 sm:text-xs sm:font-medium sm:text-zinc-500";

function AspectLabel({ aspect }: { aspect: ReviewClaimView["aspect"] }) {
  const t = useTranslations("LensReviews.findings");
  if (!isHinted(aspect)) {
    return <span className={ASPECT_LABEL_CLS}>{t(`aspects.${aspect}`)}</span>;
  }
  return (
    <Popover.Root>
      <Popover.Trigger className={cn(QUIET_TRIGGER_CLS, ASPECT_LABEL_CLS)}>{t(`aspects.${aspect}`)}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={6} collisionPadding={12}>
          <Popover.Popup className={cn(MENU_POPUP_CLS, "max-w-64 px-3 py-2 text-xs leading-relaxed text-zinc-700")}>
            {t(`aspectHint.${aspect}`)}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * One grid serves both layouts so each control renders once: on a phone the icon, aspect and group share a header row above
 * full-width claims; from `sm` the group and aspect form a left column beside the icon and claims.
 */
function AspectRow({ block, groupLabel, citations }: { block: ReviewAspectBlock; groupLabel: string; citations: Citations }) {
  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-center gap-x-1.5 border-b border-zinc-100 py-3.5 last:border-b-0 sm:grid-cols-[120px_auto_1fr] sm:items-start sm:gap-x-0 sm:py-4">
      <PolarityIcon polarity={block.polarity} className="size-[15px] sm:col-start-2 sm:row-start-1 sm:mt-[3px] sm:mr-2.5 sm:ml-4 sm:size-4" />
      <div className="contents sm:col-start-1 sm:row-start-1 sm:flex sm:flex-col sm:items-start sm:gap-0.5 sm:pt-0.5">
        <AspectLabel aspect={block.aspect} />
        <span className="justify-self-end text-[11.5px] font-medium text-zinc-400 sm:order-first sm:text-[11px]">{groupLabel}</span>
      </div>
      <div className="col-span-3 mt-1.5 flex min-w-0 flex-col gap-2.5 text-[13.5px] leading-relaxed text-zinc-700 sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:mt-0 sm:text-sm">
        {block.claims.map((claim) => (
          <Fragment key={claim.text}>
            <div>
              <p>{claim.text}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <ReviewsButton claim={claim} citations={citations} />
                <StaleHint claim={claim} />
              </div>
            </div>
            {claim.details.map((detail, i) => (
              <div key={i}>
                <p>{detail.text}</p>
                {citations.byKey.has(detail.id) ? (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <SourceButton ids={[detail.id]} reviewCount={1} aspect={block.aspect} citations={citations} />
                  </div>
                ) : null}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </li>
  );
}

/** What published reviews say about the lens, by aspect. Renders nothing without findings. */
export default function LensReviewSummary({ lensId }: { lensId: string }) {
  const locale = useLocale();
  const t = useTranslations("LensReviews.findings");
  const tSupport = useTranslations("Support");
  const { data } = useQuery(lensReviewsQuery(lensId, locale));
  const layout = useMemo(() => (data ? layoutReviews(data) : null), [data]);
  const citations = useMemo(
    () => (data && layout ? numberSources(layout.sourceOrder, data.sources) : null),
    [data, layout],
  );
  if (!data || !layout || !citations || layout.total === 0) {
    return null;
  }

  return (
    <div
      id="lens-review-findings"
      data-nosnippet=""
      className={cn(ANCHORED_SECTION_CLS, "gap-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white")}
    >
      <ReviewSourceBar count={citations.list.length} />
      {layout.overall ? <OverallVerdict claim={layout.overall} citations={citations} /> : null}

      {layout.groups.length > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5 text-xs text-zinc-500 sm:px-6">
            <span className="shrink-0 font-medium text-zinc-400">{t("breakdown")}</span>
            <PolarityLegend />
          </div>
          <ul className="px-4 sm:px-6">
            {layout.groups.flatMap(({ group, aspects }) =>
              aspects.map((block) => <AspectRow key={block.aspect} block={block} groupLabel={t(`groups.${group}`)} citations={citations} />),
            )}
          </ul>
        </>
      ) : null}
      <SourceList list={citations.list} className="border-t border-zinc-100 px-4 py-3 sm:px-6" />
      <SupportPitch
        entry="review_strip"
        title={tSupport("reviewStripTitle")}
        body={tSupport("reviewStripBody")}
        className="border-t border-zinc-200 bg-zinc-50/70 px-4 py-4 sm:px-6"
      />
    </div>
  );
}
