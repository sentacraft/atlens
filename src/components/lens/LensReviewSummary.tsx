"use client";

import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, CircleCheck, Clock, Lock, MessagesSquare, type LucideProps } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SourceList, SourceNumber, useSourceFacts } from "@/components/askiris/ReviewSources";
import {
  ACTION_PRIMARY_CLS,
  ANCHORED_SECTION_CLS,
  MENU_POPUP_CLS,
  REVIEW_NEGATIVE_CLS,
  REVIEW_POSITIVE_CLS,
  REVIEW_VERDICT_CHIP_CLS,
} from "@/config/ui-tokens";
import { useSignInDialog } from "@/context/SignInDialogProvider";
import { numberSources, sourceHref, type Citations } from "@/lib/askiris/review-citations";
import { accountUser, authClient } from "@/lib/auth-client";
import { lensReviewsQuery } from "@/lib/lens/reviews-client";
import { layoutReviews, type LensReviewsView, type ReviewAspectBlock, type ReviewClaimView } from "@/lib/lens/reviews-view";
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
    <div aria-hidden className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs leading-[18px] text-zinc-500 sm:gap-x-4">
      {POLARITY_LEGEND.map((polarity) => {
        const { Icon, cls } = POLARITY_ICON[polarity];
        return (
          <span key={polarity} className="inline-flex items-center gap-1.5">
            <Icon className={cn("size-3.5 shrink-0", cls)} />
            {t(`polarity.${polarity}`)}
          </span>
        );
      })}
    </div>
  );
}

const QUIET_TRIGGER_CLS =
  "text-left text-xs leading-[18px] text-zinc-500 underline decoration-zinc-300 decoration-dotted underline-offset-[3px] outline-none hover:text-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400";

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

/** The lens's overall verdict, set apart from the findings below it: which way reviewers lean, then the verdict itself. */
function OverallVerdict({ claim, citations }: { claim: ReviewClaimView; citations: Citations }) {
  const t = useTranslations("LensReviews.findings");
  const disputed = claim.agreement === "conflict";
  const Icon = disputed ? MessagesSquare : POLARITY_ICON[claim.polarity].Icon;
  return (
    <div className="mb-3 flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:px-5 sm:py-[18px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold text-zinc-900">{t("summary")}</span>
        <span className={cn("inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-xs font-medium", REVIEW_VERDICT_CHIP_CLS[disputed ? "mixed" : claim.polarity])}>
          <Icon className="size-3 shrink-0" aria-hidden />
          {disputed ? t("conflict") : t(`verdict.${claim.polarity}`)}
        </span>
      </div>
      <p className="text-[17px] leading-7 font-semibold text-zinc-900 sm:text-lg">{claim.text}</p>
      <p className="text-xs text-zinc-500">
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

function CollapsedRow({ claim, citations }: { claim: ReviewClaimView; citations: Citations }) {
  return (
    <li className="border-b border-zinc-100 py-2.5 last:border-b-0">
      <p className="text-sm leading-[22px] text-zinc-800">{claim.text}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <ReviewsButton claim={claim} citations={citations} />
        <StaleHint claim={claim} />
      </div>
    </li>
  );
}

/** Aspects whose names a general reader may not know; their label opens a one-line explanation. */
const HINTED_ASPECTS = ["field_curvature", "coma", "astigmatism", "focus_shift", "focus_breathing"] as const;
type HintedAspect = (typeof HINTED_ASPECTS)[number];
const isHinted = (aspect: ReviewClaimView["aspect"]): aspect is HintedAspect => (HINTED_ASPECTS as readonly string[]).includes(aspect);

function AspectLabel({ aspect }: { aspect: ReviewClaimView["aspect"] }) {
  const t = useTranslations("LensReviews.findings");
  if (!isHinted(aspect)) {
    return <span className="text-xs text-zinc-500">{t(`aspects.${aspect}`)}</span>;
  }
  return (
    <Popover.Root>
      <Popover.Trigger className={cn(QUIET_TRIGGER_CLS, "self-start")}>{t(`aspects.${aspect}`)}</Popover.Trigger>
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

function ExpandedRow({ block, citations }: { block: ReviewAspectBlock; citations: Citations }) {
  return (
    <li className="flex gap-2.5 border-b border-zinc-100 py-3 last:border-b-0">
      <PolarityIcon polarity={block.polarity} className="mt-[3px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <AspectLabel aspect={block.aspect} />
        <div className="flex flex-col gap-2.5">
          {block.claims.map((claim) => (
            <Fragment key={claim.text}>
              <div>
                <p className="text-sm leading-[22px] text-zinc-800">{claim.text}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <ReviewsButton claim={claim} citations={citations} />
                  <StaleHint claim={claim} />
                </div>
              </div>
              {claim.details.map((detail, i) => (
                <div key={i}>
                  <p className="text-sm leading-[22px] text-zinc-800">{detail.text}</p>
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
      </div>
    </li>
  );
}

function SideList({
  polarity,
  claims,
  citations,
}: {
  polarity: "positive" | "negative";
  claims: ReviewClaimView[];
  citations: Citations;
}) {
  const t = useTranslations("LensReviews.findings");
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
        <PolarityIcon polarity={polarity} />
        <h3 className="text-sm font-semibold text-zinc-900">{t(polarity === "positive" ? "pros" : "cons")}</h3>
      </div>
      <ul>
        {claims.map((claim) => (
          <CollapsedRow key={claim.aspect + claim.text} claim={claim} citations={citations} />
        ))}
      </ul>
    </div>
  );
}

const REVIEWS_ANCHOR = "reviews";

const SKELETON_WIDTHS = ["w-4/5", "w-3/5", "w-11/12", "w-1/2", "w-3/4", "w-2/3"];

/**
 * What a guest sees past the overall verdict: the groups and aspect names over placeholder bars, blurred, under a card that
 * counts the findings per group and asks them to sign in. Nothing of what the findings say, or which way they lean, is sent.
 */
function LockedFindings({ groups, onSignIn }: { groups: NonNullable<LensReviewsView["locked"]>["groups"]; onSignIn: () => void }) {
  const t = useTranslations("LensReviews.findings");
  const total = groups.reduce((sum, { count }) => sum + count, 0);
  return (
    <div className="relative overflow-hidden rounded-xl">
      <div aria-hidden className="pointer-events-none absolute inset-0 grid gap-6 px-2 pt-1 opacity-75 blur-[3px] sm:grid-cols-3">
        {groups.map(({ group, aspects }) => (
          <div key={group} className="flex flex-col">
            <h3 className="border-b border-zinc-200 pb-2 text-sm font-semibold text-zinc-900">{t(`groups.${group}`)}</h3>
            {aspects.map((aspect, i) => (
              <div key={aspect} className="flex flex-col gap-2 border-b border-zinc-100 py-2.5">
                <span className="text-xs text-zinc-500">{t(`aspects.${aspect}`)}</span>
                <div className={cn("h-2.5 rounded-full bg-zinc-200", SKELETON_WIDTHS[i % SKELETON_WIDTHS.length])} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/10 via-white/45 via-[68%] to-white" />
      <div className="relative flex justify-center px-1 pt-10 pb-5 sm:px-4 sm:pt-9 sm:pb-6">
        <div className="flex w-full flex-col items-center gap-2.5 rounded-2xl border border-zinc-200 bg-white p-5 text-center shadow-lg sm:w-[400px]">
          <div className="flex size-9 items-center justify-center rounded-full bg-zinc-100">
            <Lock className="size-4 text-zinc-900" aria-hidden />
          </div>
          <p className="text-[15px] font-semibold text-zinc-900">{t("lockedTitle", { count: total })}</p>
          <ul className="flex flex-wrap justify-center gap-1.5">
            {groups.map(({ group, count }) => (
              <li key={group} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
                {t("groupCount", { group: t(`groups.${group}`), count: String(count) })}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onSignIn}
            className={cn(ACTION_PRIMARY_CLS, "mt-1 h-11 self-stretch rounded-lg px-5 text-sm font-medium sm:h-10 sm:self-center")}
          >
            {t("signIn")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What published reviews say about the lens, expanded by aspect by default with an option to collapse to strengths and weaknesses. Renders nothing without findings. */
export default function LensReviewSummary({ lensId }: { lensId: string }) {
  const locale = useLocale();
  const t = useTranslations("LensReviews.findings");
  const format = useFormatter();
  const { data: session } = authClient.useSession();
  const openSignIn = useSignInDialog();
  const { data } = useQuery(lensReviewsQuery(lensId, locale, Boolean(accountUser(session))));
  const [expanded, setExpanded] = useState(true);
  const [askedToSignIn, setAskedToSignIn] = useState(false);
  const [linked, setLinked] = useState(() => typeof window !== "undefined" && window.location.hash === `#${REVIEWS_ANCHOR}`);
  const sectionRef = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => (data ? layoutReviews(data) : null), [data]);
  const citations = useMemo(
    () => (data && layout ? numberSources(layout.sourceOrder, data.sources) : null),
    [data, layout],
  );
  const autoOpen = Boolean(data && !data.locked && (askedToSignIn || linked));
  useEffect(() => {
    if (autoOpen) {
      sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [autoOpen]);
  const open = expanded || autoOpen;
  // Where the section's top sat on screen before the findings opened or closed. Chrome's scroll
  // anchoring otherwise anchors on a node below the section and scrolls the page as the findings grow.
  const pinnedTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const top = pinnedTop.current;
    if (top === null) {
      return;
    }
    pinnedTop.current = null;
    const restore = () => {
      const section = sectionRef.current;
      if (section) {
        window.scrollBy(0, section.getBoundingClientRect().top - top);
      }
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const pinPlace = () => {
    pinnedTop.current = sectionRef.current?.getBoundingClientRect().top ?? null;
  };
  const locked = data?.locked;
  if (!data || !layout || !citations || (layout.total === 0 && !locked?.groups.length)) {
    return null;
  }
  const collapse = () => {
    setExpanded(false);
    setAskedToSignIn(false);
    setLinked(false);
  };
  const disputed = layout.groups
    .flatMap(({ aspects }) => aspects)
    .filter(({ claims }) => claims.some((claim) => claim.agreement === "conflict"))
    .map(({ aspect }) => t(`aspects.${aspect}`).toLowerCase());
  const disputedLine =
    disputed.length > 0 ? (
      <p className="flex items-center gap-1.5 text-[13px] text-zinc-600">
        <MessagesSquare className="size-3.5 shrink-0 text-zinc-500" aria-hidden />
        {t("disagree", { aspects: format.list(disputed, { type: "conjunction" }) })}
      </p>
    ) : null;

  return (
    <div ref={sectionRef} id="lens-review-findings" data-nosnippet="" className={ANCHORED_SECTION_CLS}>
      {layout.overall ? <OverallVerdict claim={layout.overall} citations={citations} /> : null}

      {locked && locked.groups.length > 0 ? (
        <LockedFindings
          groups={locked.groups}
          onSignIn={() => {
            setAskedToSignIn(true);
            openSignIn("reviews", { returnTo: `${window.location.href.split("#")[0]}#${REVIEWS_ANCHOR}` });
          }}
        />
      ) : open ? (
        <>
          <PolarityLegend />
          {layout.groups.map(({ group, aspects }) => (
            <div key={group} className="flex flex-col">
              <div className="flex items-baseline gap-1.5 border-b border-zinc-200 pb-2">
                <h4 className="text-sm font-semibold text-zinc-900">{t(`groups.${group}`)}</h4>
              </div>
              <ul>
                {aspects.map((block) => (
                  <ExpandedRow key={block.aspect} block={block} citations={citations} />
                ))}
              </ul>
            </div>
          ))}
          <SourceList list={citations.list} className="mt-1 border-t border-zinc-100 px-1 pt-2" />
        </>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-8">
          {layout.pros.length > 0 ? <SideList polarity="positive" claims={layout.pros} citations={citations} /> : null}
          {layout.cons.length > 0 ? <SideList polarity="negative" claims={layout.cons} citations={citations} /> : null}
        </div>
      )}

      {locked ? null : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          {open ? <span className="hidden sm:block" /> : (disputedLine ?? <span className="hidden sm:block" />)}
          {layout.total > layout.pros.length + layout.cons.length ? (
            <button
              type="button"
              onClick={() => {
                pinPlace();
                if (open) {
                  collapse();
                } else {
                  setExpanded(true);
                }
              }}
              aria-expanded={open}
              className="min-h-11 shrink-0 rounded-lg border border-zinc-200 bg-white px-3 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 sm:min-h-8"
            >
              {open ? t("collapse") : t("expand", { count: String(layout.total) })}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
