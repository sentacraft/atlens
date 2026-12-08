import { z } from "zod";
import {
  REVIEW_AGREEMENTS,
  REVIEW_ASPECTS,
  REVIEW_KINDS,
  REVIEW_POLARITIES,
  STALENESS_REASONS,
  type LensReviewClaim,
  type LensReviewSource,
  type ReviewAspect,
} from "./reviews";

/** The sections a lens page groups claims into, in order; `overall` leads on its own and `award` is not shown. */
export const REVIEW_GROUPS = {
  image: [
    "resolution_center", "resolution_edge", "bokeh", "chromatic_aberration", "flare", "distortion", "vignetting",
    "color", "field_curvature", "astigmatism", "coma", "focus_shift", "sunstar",
  ],
  focus: ["autofocus", "manual_focus", "focus_breathing", "stabilization"],
  build: ["build", "handling", "size_weight", "weather_sealing", "close_focus", "compatibility", "sample_variation"],
} as const satisfies Record<string, readonly ReviewAspect[]>;
export type ReviewGroup = keyof typeof REVIEW_GROUPS;

/** What a lens page shows of the review store: one language, and only the fields it renders. */
export const lensReviewsViewSchema = z.object({
  sources: z.array(
    z.object({
      id: z.string(),
      url: z.string(),
      site: z.string(),
      kind: z.enum(REVIEW_KINDS),
      published: z.string().optional(),
      bodies: z.array(z.string()).optional(),
    }),
  ),
  claims: z.array(
    z.object({
      aspect: z.enum(REVIEW_ASPECTS),
      polarity: z.enum(REVIEW_POLARITIES),
      agreement: z.enum(REVIEW_AGREEMENTS),
      text: z.string(),
      sources: z.array(z.string()),
      reviewCount: z.number(),
      outletCount: z.number(),
      details: z.array(z.object({ id: z.string(), text: z.string() })),
      /** Why some of the claim's sources may not hold on current bodies; empty when none applies. */
      staleness: z.array(z.enum(STALENESS_REASONS)),
      otherMount: z.boolean(),
    }),
  ),
  /** Set when a guest got only the overall verdict: what the full view, for an account, holds. */
  locked: z
    .object({
      /** Per group, how many findings it holds and on which aspects; never what they say or which way they lean. */
      groups: z.array(
        z.object({
          group: z.enum(Object.keys(REVIEW_GROUPS) as [ReviewGroup, ...ReviewGroup[]]),
          count: z.number(),
          aspects: z.array(z.enum(REVIEW_ASPECTS)),
        }),
      ),
    })
    .optional(),
});
export type LensReviewsView = z.infer<typeof lensReviewsViewSchema>;
export type ReviewClaimView = LensReviewsView["claims"][number];
export type ReviewSourceView = LensReviewsView["sources"][number];

/** Narrows a stored row to what a lens page renders, in the page's language. */
export function toLensReviewsView(
  row: { sources: LensReviewSource[]; claims: LensReviewClaim[] },
  locale: string,
): LensReviewsView {
  const zh = locale === "zh";
  return {
    sources: row.sources.map(({ id, url, site, kind, published, bodies }) => ({ id, url, site, kind, published, bodies })),
    claims: row.claims.map((claim) => ({
      aspect: claim.aspect,
      polarity: claim.polarity,
      agreement: claim.agreement,
      text: zh ? claim.textZh : claim.text,
      sources: claim.sources,
      reviewCount: claim.reviewCount,
      outletCount: claim.outletCount,
      details: (claim.details ?? []).map((detail) => ({ id: detail.id, text: zh ? detail.textZh : detail.text })),
      staleness: [...new Set((claim.staleness ?? []).map((entry) => entry.reason))],
      otherMount: claim.otherMount === true,
    })),
  };
}

const COLLAPSED_PER_SIDE = 4;

// Within a group, findings more reviews agree on come first; ties keep the group's aspect order.
function byWeight(order: readonly ReviewAspect[]) {
  return (a: ReviewClaimView, b: ReviewClaimView) =>
    b.reviewCount - a.reviewCount || order.indexOf(a.aspect) - order.indexOf(b.aspect);
}

export interface ReviewAspectBlock {
  aspect: ReviewAspect;
  polarity: ReviewClaimView["polarity"];
  claims: ReviewClaimView[];
}

export interface ReviewLayout {
  overall?: ReviewClaimView;
  groups: { group: ReviewGroup; aspects: ReviewAspectBlock[] }[];
  /** The collapsed view: the best-supported strengths and weaknesses, at most one per aspect per side. */
  pros: ReviewClaimView[];
  cons: ReviewClaimView[];
  /** Source ids in the order their markers are numbered, across the expanded view. */
  sourceOrder: string[];
  total: number;
}

function aspectPolarity(claims: ReviewClaimView[]): ReviewClaimView["polarity"] {
  const first = claims[0].polarity;
  return claims.every((claim) => claim.polarity === first) ? first : "mixed";
}

function groupByAspect(claims: ReviewClaimView[], order: readonly ReviewAspect[]): ReviewAspectBlock[] {
  const byAspect = new Map<ReviewAspect, ReviewClaimView[]>();
  for (const claim of claims) {
    const list = byAspect.get(claim.aspect);
    if (list) {
      list.push(claim);
    } else {
      byAspect.set(claim.aspect, [claim]);
    }
  }
  return [...byAspect.entries()]
    .map(([aspect, list]) => {
      list.sort((a, b) => b.reviewCount - a.reviewCount);
      return { aspect, polarity: aspectPolarity(list), claims: list };
    })
    .sort((a, b) => b.claims[0].reviewCount - a.claims[0].reviewCount || order.indexOf(a.aspect) - order.indexOf(b.aspect));
}

function pickSide(ranked: ReviewClaimView[], polarity: "positive" | "negative"): ReviewClaimView[] {
  const picked: ReviewClaimView[] = [];
  const seen = new Set<ReviewAspect>();
  for (const claim of ranked) {
    if (claim.polarity !== polarity || seen.has(claim.aspect)) {
      continue;
    }
    seen.add(claim.aspect);
    picked.push(claim);
    if (picked.length === COLLAPSED_PER_SIDE) {
      break;
    }
  }
  return picked;
}

/** Arranges a lens's claims for its page: the overall verdict, the groups, and the collapsed strengths and weaknesses. */
export function layoutReviews(view: LensReviewsView): ReviewLayout {
  const allAspects = Object.values(REVIEW_GROUPS).flat() as ReviewAspect[];
  const overall = view.claims.find((claim) => claim.aspect === "overall");
  const groups = (Object.keys(REVIEW_GROUPS) as ReviewGroup[])
    .map((group) => ({
      group,
      aspects: groupByAspect(
        view.claims.filter((claim) => (REVIEW_GROUPS[group] as readonly ReviewAspect[]).includes(claim.aspect)),
        REVIEW_GROUPS[group],
      ),
    }))
    .filter(({ aspects }) => aspects.length > 0);
  const expandedClaims = groups.flatMap(({ aspects }) => aspects.flatMap(({ claims }) => claims));
  const ranked = [...expandedClaims].sort(byWeight(allAspects));
  const sourceOrder = [
    ...new Set(
      [...(overall ? [overall] : []), ...expandedClaims].flatMap((claim) => [
        ...claim.sources,
        ...claim.details.map((detail) => detail.id),
      ]),
    ),
  ];
  return {
    overall,
    groups,
    pros: pickSide(ranked, "positive"),
    cons: pickSide(ranked, "negative"),
    sourceOrder,
    total: (overall ? 1 : 0) + ranked.length,
  };
}

/** What a guest gets: the overall verdict without its details, the sources it cites, and how many findings each group holds. */
export function previewReviews(view: LensReviewsView): LensReviewsView {
  const layout = layoutReviews(view);
  const claims = layout.overall ? [{ ...layout.overall, details: [] }] : [];
  const cited = new Set(claims.flatMap((claim) => claim.sources));
  return {
    sources: view.sources.filter((source) => cited.has(source.id)),
    claims,
    locked: {
      groups: layout.groups.map(({ group, aspects }) => ({
        group,
        count: aspects.reduce((sum, block) => sum + block.claims.length, 0),
        aspects: aspects.map(({ aspect }) => aspect),
      })),
    },
  };
}
