import { getToolName, isToolUIPart, tool, type UIMessage } from "ai";
import { z } from "zod";
import { FILTER_FEATURE_KEYS, FOCUS_MOTOR_CLASSES } from "@/lib/lens/lens";
import { getLensesByMount } from "@/lib/lens/data";
import { buildLensSearchIndex, searchLensIndex } from "@/lib/lens/search";
import {
  recallLenses,
  recommendLenses,
  listLenses,
  resolveLens,
  toDetailed,
  toRecalled,
  RECALL_SORT_NAMES,
  RECALL_OMITTED_NOTE,
  LENS_TABLE_COLUMNS,
} from "@/lib/ai/recall";
import { lensRef, buildRefIndex, sourceRef } from "@/lib/ai/lens-ref";
import { groupLensImages } from "@/lib/askiris/lens-image-galleries";
import { figureLabel } from "@/lib/ai/figure-label";
import { filterSupportedTableColumns, LENS_TABLE_RENDERERS, tableLabelsForLocale } from "@/lib/ai/lens-table-cells";
import { groupMtfCharts, type MtfChart } from "@/lib/ai/mtf-comparison";
import { lensDetailImages, lensImageRequestsSchema, MAX_IMAGES_PER_CALL, type LensDetailDisplayImage, type LensImageEntry } from "@/lib/ai/lens-detail-images";
import { OPTICAL_TRAITS, type ApertureValue, type Mount } from "@/lib/types";
import { ASK_FOR_GEAR, gearRequestInputSchema, gearRequestOutputSchema } from "@/lib/ai/gear-request";
import { ASK_CHOICES, choiceRequestInputSchema, choiceRequestOutputSchema } from "@/lib/ai/choice-request";
import { introField, leadModelNote } from "@/lib/ai/presentation-lead";
import { SITE_TOPICS, siteFacts } from "@/lib/site-facts";
import { SPEC_GUIDE } from "@/lib/ai/spec-guide";
import { fillUiStrings } from "@/lib/ui-strings";
import { bodyQuerySchema, queryBodies } from "@/lib/body/query";
import { favoritesOnMount } from "@/lib/ai/favorites";
import type { GearSummary } from "@/lib/ai/gear-context";
import { REVIEW_ASPECTS } from "@/lib/lens/reviews";
import { prepareFeedback, prepareFeedbackInputSchema } from "@/lib/feedback/prepare-feedback";
import type { LensReviews } from "@/lib/lens/reviews-repository";

const DEFAULT_RECALL_LIMIT = 20;
const MAX_RECALL_LIMIT = 50;

// A model fills an unset bound with 0, which no requirement ever means; the message tells it to retry with null.
const bound = () => z.number().positive("A bound must be a positive number. Use null, not 0, for an unrestricted bound.");

const recallConstraintsSchema = z.object({
  brands: z
    .array(z.string())
    .nullish()
    .describe("Brand whitelist, lowercase (e.g. 'fujifilm', 'sigma', 'viltrox')."),
  type: z.enum(["prime", "zoom"]).nullish(),
  focus: z
    .enum(["auto", "manual"])
    .nullish()
    .describe("auto = autofocus, manual = manual-focus only."),
  usage: z
    .enum(["photo", "cine"])
    .nullish()
    .describe(
      "Defaults to photo; cine lenses appear only when set to cine.",
    ),
  features: z
    .array(z.enum(FILTER_FEATURE_KEYS))
    .nullish()
    .describe(
      "Lens must have ALL of these. ois = stabilization, wr = weather-resistant.",
    ),
  opticalTraits: z
    .array(z.enum(OPTICAL_TRAITS))
    .nullish()
    .describe(
      "Restrict to lenses having any of these only when explicitly requested. " +
        "fisheye/tilt/shift/anamorphic/probe are hidden unless named here; macro lenses always appear " +
        "when omitted, so setting macro only excludes non-macro lenses (only set it when the user " +
        "explicitly asks for a macro lens; for general close-up or still-life subjects, omit it and use closestFocus/mostMagnification).",
    ),
  coversFocals: z
    .array(bound())
    .nullish()
    .describe(
      "Native focal lengths in mm (the number printed on the lens, not the full-frame " +
        "equivalent) the lens must reach, matched within a small tolerance. Each value is " +
        "required independently, so the lens's range must include every one — two or more " +
        "values exclude every prime.",
    ),
  // Not a [min, max] tuple: it compiles to prefixItems, which Google's function
  // declarations reject.
  focalWithin: z
    .object({ min: bound().nullish(), max: bound().nullish() })
    .nullish()
    .describe(
      "Native focal window in mm (the number printed on the lens, not the full-frame " +
        "equivalent); an omitted end is open. The lens's ENTIRE focal range must lie inside it.",
    ),
  minReach: bound()
    .nullish()
    .describe("Native mm; a hard lower bound on the lens's longest focal length (its tele end)."),
  maxWide: bound()
    .nullish()
    .describe("Native mm; a hard upper bound on the lens's shortest focal length (its wide end)."),
  maxWeightG: bound()
    .nullish()
    .describe("Grams; a hard upper bound on lens weight."),
  maxLengthMm: bound()
    .nullish()
    .describe("Barrel length ceiling in mm; a hard upper bound."),
  maxApertureF: z
    .object({ wide: bound().nullish(), tele: bound().nullish() })
    .nullish()
    .describe(
      "f-number ceiling at each zoom end (smaller = wider); a hard bound. Omit or keep wide (e.g. 2.8) unless the user asked for a specific aperture.",
    ),
  maxPrice: bound()
    .nullish()
    .describe("Price ceiling in the user's currency (CNY for zh, USD for en)."),
  minMagnification: bound()
    .nullish()
    .describe(
      "Minimum magnification ratio (1 = life-size); a hard lower bound.",
    ),
  maxMinFocusDistanceCm: bound()
    .nullish()
    .describe(
      "Minimum focus distance ceiling in cm (uses the shortest focus mode when a macro mode exists); a hard upper bound.",
    ),
  minApertureBladeCount: bound()
    .nullish()
    .describe(
      "Minimum aperture blade count; a hard lower bound.",
    ),
  minReleaseYear: bound()
    .nullish()
    .describe("Only lenses released in or after this year; a hard lower bound."),
  filterMm: bound()
    .nullish()
    .describe(
      "Exact front filter thread diameter in mm (e.g. 58, 62, 67); excludes lenses without a filter thread.",
    ),
  focusMotorClasses: z
    .array(z.enum(FOCUS_MOTOR_CLASSES))
    .nullish()
    .describe(
      "Restrict to AF lenses whose focus motor matches any of these classes (linear = LM/HLA/VXD/VCM, stepping = STM/RXD, dc, other).",
    ),
  sortBy: z
    .enum(RECALL_SORT_NAMES)
    .nullish()
    .describe(
      "Which lenses lead the results. It orders them, it never excludes any, so the " +
        "cap keeps the ones this names. fastest = widest maximum aperture; " +
        "closestFocus = shortest minimum focus distance; " +
        "widestZoomRange = highest ratio of longest to shortest focal.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_RECALL_LIMIT)
    .nullish()
    .describe(
      `Max lenses to return for this query (default ${DEFAULT_RECALL_LIMIT}, max ${MAX_RECALL_LIMIT}). ` +
        `Raise above ${DEFAULT_RECALL_LIMIT} only when the user explicitly asks for a full list of a moderately sized set.`,
    ),
});


type RefList = { ref?: unknown }[] | undefined;

// Read loosely: stored turns are replayed even when they no longer match the tool schemas.
const RECALL_OUTPUT_REFS: Record<string, (output: never) => unknown[]> = {
  queryLenses: (output: { results?: { matches?: RefList; maybe?: { lens?: { ref?: unknown } }[] }[] }) =>
    (output.results ?? []).flatMap((result) => [
      ...(result.matches ?? []).map((lens) => lens.ref),
      ...(result.maybe ?? []).map((entry) => entry.lens?.ref),
    ]),
  // Compatibility: replies saved before searchLensByName took several names hold `results` as a flat
  // list of lenses. Drop the `ref` branch once no saved conversation predates that change (stored
  // conversations have no retention limit, so until a migration rewrites them).
  searchLensByName: (output: { results?: ({ matches?: RefList; ref?: unknown })[] }) =>
    (output.results ?? []).flatMap((entry) => entry.matches ? entry.matches.map((lens) => lens.ref) : [entry.ref]),
  myFavorites: (output: { results?: RefList }) => (output.results ?? []).map((lens) => lens.ref),
  myGear: (output: { lenses?: RefList }) => (output.lenses ?? []).map((lens) => lens.ref),
};

/** Adds every ref a recall tool returned in `messages` to `recalledRefs`. */
export function seedRecalledRefs(recalledRefs: Set<string>, messages: UIMessage[]): void {
  for (const message of messages) {
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== "output-available" || !part.output) {
        continue;
      }
      const refsOf = RECALL_OUTPUT_REFS[getToolName(part)];
      for (const ref of refsOf?.(part.output as never) ?? []) {
        if (typeof ref === "string") {
          recalledRefs.add(ref);
        }
      }
    }
  }
}

/**
 * The figure numbers already used by the assistant message this request continues: a sign-in pause
 * resumes the same message in a new request, and its numbering must carry on rather than restart.
 */
export function countShownFigures(messages: UIMessage[]): number {
  const last = messages.at(-1);
  if (last?.role !== "assistant") {return 0;}
  return last.parts.reduce((total, part) => {
    if (!isToolUIPart(part) || getToolName(part) !== "showLensImages" || part.state !== "output-available") {return total;}
    return total + ((part.output as { displayImages?: unknown[] } | null)?.displayImages?.length ?? 0);
  }, 0);
}

/** How many earlier lenses' MTF charts join a comparison, most recently shown first. */
const EARLIER_MTF_LENSES = 3;

/**
 * MTF charts inspected or shown by image tools earlier in the conversation, oldest first, each
 * named the way this reply can refer to it: by figure label when it is in the assistant message
 * a resumed turn continues, otherwise by imageRef.
 */
export function earlierMtfCharts(messages: UIMessage[]): MtfChart[] {
  const charts = new Map<string, MtfChart>();
  messages.forEach((message, index) => {
    const sameReply = index === messages.length - 1 && message.role === "assistant";
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== "output-available") {continue;}
      const toolName = getToolName(part);
      if (toolName !== "showLensImages" && toolName !== "inspectLensImages") {continue;}
      const output = part.output as {
        displayImages?: LensDetailDisplayImage[];
        inspectedImages?: LensImageEntry[];
        lenses?: { ref: string; maxAperture?: ApertureValue | null; focalNativeMm?: [number, number] }[];
      } | null;
      const entries = toolName === "showLensImages" ? output?.displayImages : output?.inspectedImages;
      for (const entry of entries ?? []) {
        if (entry.image.role !== "mtf") {continue;}
        const lens = output?.lenses?.find(({ ref }) => ref === entry.lensRef);
        const label = toolName === "showLensImages" ? (entry as LensDetailDisplayImage).figureLabel : undefined;
        charts.set(`${entry.lensRef}:${entry.image.id}`, {
          lensRef: entry.lensRef,
          maxAperture: lens?.maxAperture ?? null,
          zoom: lens?.focalNativeMm ? lens.focalNativeMm[0] !== lens.focalNativeMm[1] : false,
          image: entry.image,
          name:
            toolName === "inspectLensImages"
              ? `${entry.imageRef} (inspected earlier)`
              : sameReply && label
                ? label
                : `${entry.imageRef} (shown in an earlier reply)`,
        });
      }
    }
  });
  return [...charts.values()];
}

/** Data the tools read beyond the catalogue: the user's account and the review store. */
export interface ToolData {
  /** Favorite lens ids, newest first, or null for a guest. */
  favorites: () => Promise<string[] | null>;
  gear: () => Promise<GearSummary>;
  /** Review claims by lens id; a lens without any is absent. */
  reviews: (lensIds: string[]) => Promise<Map<string, LensReviews>>;
  /** Independent review counts by lens id; lenses without any are absent. */
  reviewCounts: (lensIds: string[]) => Promise<Map<string, number>>;
}

// Iris writes in the user's language from the English; the Chinese copy is for lens pages.
function withoutChinese<T extends { textZh?: string }>(value: T): Omit<T, "textZh"> {
  const copy = { ...value };
  delete copy.textZh;
  return copy;
}

// Returned with every lensReviews result, so the reading rules arrive with the data they govern.
const REVIEWS_NOTE =
  "Each claim summarizes the reviews it cites; it is not Atlens's own testing. Say how many reviews back it " +
  "(reviewCount, outletCount), and who says what when agreement is conflict or basis_differs. On measurable " +
  "aspects, measured reviews outrank hands_on ones. An otherMount claim was tested on another mount's version: " +
  "say so, and use it as reference only. staleness names the only reviews whose body-dependent finding may not " +
  "hold on current bodies, each with its reason: attribute age or an unstated body to those reviews alone, and " +
  "weigh it against the user's camera. An aspect with no claim has no review findings anywhere on Atlens: say so " +
  "rather than judge it yourself or point to another Atlens page. Never write a review's url: the source " +
  "links turn into numbered notes that open it.";

// Returned with every queryLenses result, so the reading rules arrive with the data they govern.
const QUERY_LENSES_NOTE =
  "`maybe` holds lenses with no data on a constrained or sorted field: surface them, never drop them. " +
  `Each query returns at most ${DEFAULT_RECALL_LIMIT} lenses by default (up to ${MAX_RECALL_LIMIT} via limit); ` +
  "totalMatched counts the matches beyond that, and there is no paging. " +
  "reviewCount (when present) is how many independent reviews Atlens holds — use it to spot widely reviewed candidates to inspect via lensReviews, not as a quality score or hard filter. " +
  "Present primary picks via recommendLenses (or listLenses for a full table); secondary alternatives can stay inline in prose. " +
  "Always link every lens named in prose as [Lens Name](lens:ref), copying ref verbatim.";

// Returned with every queryBodies result, so the boundary arrives with the data it governs.
const BODIES_NOTE =
  "Discontinued bodies are included and say so. `maybe` holds bodies with no figure for a filtered field: " +
  "surface them, never drop them. A field in a record's notInData is not in the catalogue: say so, never guess it. " +
  "The catalogue holds specs only: no prices, reviews, test results or buying advice for bodies. Asked for any of " +
  "those, say Atlens has none and stop at the specs; do not judge a body's worth, handling or image quality from memory.";

// What one call returns at most; longer lists are cut, not rejected, so the model needs no retry.
const MAX_DETAIL_REFS = 6;
const MAX_REVIEW_REFS = 6;

function capRefs(refs: string[], limit: number): { kept: string[]; notReturned?: { refs: string[]; note: string } } {
  if (refs.length <= limit) {
    return { kept: refs };
  }
  const omitted = refs.slice(limit);
  return {
    kept: refs.slice(0, limit),
    notReturned: {
      refs: omitted,
      note: `Only the first ${limit} refs are returned per call. Call again with these for the rest, if the answer needs them.`,
    },
  };
}

/**
 * `recalledRefs` gates every tool that takes a ref; the recall tools add to it, and
 * `seedRecalledRefs` adds the refs they returned earlier in the conversation.
 */
// Options are keyed by provider, and a provider reads only its own key: the OpenAI-compatible
// providers (Qwen, GLM, OpenRouter) take no per-image option and fetch the URL as is.
const IMAGE_READING_OPTIONS = { deepseek: { imageDetail: "original" }, openai: { imageDetail: "high" } };

const MTF_READING = "Read a chart only from curves you can make out: match each legend entry to a visible curve by colour and line style, with its frequency, aperture and S/M, and say so when an entry matches no visible curve. Read values against the gridlines to about 0.05, each tied to its series. For the edge or corners, read the right end of the curve and any dip or rise before it.";

export function buildLensTools(
  mount: Mount,
  locale: string,
  tBrand: (brand: string) => string,
  data: ToolData,
  recalledRefs: Set<string>,
  // Filled with the next figure number once the history is resolved, like recalledRefs.
  // `mtfShown` holds the MTF charts inspected or shown earlier and in this request, oldest first.
  figures: { next: number; mtfShown?: MtfChart[]; inspectedRefs?: Set<string> } = { next: 1 },
) {
  const mountLabel = mount === "G" ? "Fujifilm GFX" : "Fujifilm X";
  const contextRefs = buildRefIndex(getLensesByMount(mount, locale));
  const inspectedRefs = (figures.inspectedRefs ??= new Set<string>());
  const lensImagesInputSchema = z.object({
    lenses: z.array(z.object({
      ref: z.string().describe("Lens ref from an earlier recall result."),
      images: lensImageRequestsSchema.describe("Images for this lens. Lens search constraints are not chart test conditions."),
    })).min(1).describe(`At most ${MAX_DETAIL_REFS} lenses are returned per call.`),
  });
  const showLensImagesInputSchema = z.object({ intro: introField(false), ...lensImagesInputSchema.shape });
  const recalledLenses = (refs: string[]) => {
    const byRef = contextRefs;
    return refs.map((ref) => {
      if (!recalledRefs.has(ref)) {
        throw new Error(
          `Lens ref "${ref}" was not returned by a recall tool ` +
            `in this conversation. Look it up first, and pass the ref exactly as it appears.`,
        );
      }
      const lens = byRef.get(ref);
      if (!lens) {
        throw new Error(`Unknown lens ref "${ref}".`);
      }
      return lens;
    });
  };
  const collectLensImages = (lenses: z.infer<typeof lensImagesInputSchema>["lenses"]) => {
    const { kept, notReturned } = capRefs(lenses.map(({ ref }) => ref), MAX_DETAIL_REFS);
    const selectedImages: LensImageEntry[] = [];
    const lensOutputs = recalledLenses(kept).map((lens, index) => {
      const { name, maxAperture, focalNativeMm } = resolveLens(lens, locale, tBrand);
      const { images, results, displayImages: selected, unservedImages } = lensDetailImages(
        lens,
        kept[index],
        name,
        lenses.find(({ ref }) => ref === kept[index])?.images,
        MAX_IMAGES_PER_CALL - selectedImages.length,
      );
      selectedImages.push(...selected);
      return {
        ref: kept[index],
        name,
        maxAperture,
        focalNativeMm,
        images,
        ...(results.length ? { imageResults: results } : {}),
        ...(unservedImages.length ? { unservedImages, unservedNote: "These image types exist for this lens but are not served here; they are on the lens's page." } : {}),
      };
    });
    return { selectedImages, lensOutputs, notReturned };
  };
  const recordAndGroupMtf = <T extends LensImageEntry>(
    entries: T[],
    lensOutputs: ReturnType<typeof collectLensImages>["lensOutputs"],
    labelOf: (entry: T) => string,
  ) => {
    // Compare this call's charts against the most recent other lenses' charts across turns and tools.
    const now: MtfChart[] = entries.filter(({ image }) => image.role === "mtf").map((entry) => {
      const lens = lensOutputs.find((candidate) => candidate.ref === entry.lensRef);
      return {
        lensRef: entry.lensRef,
        image: entry.image,
        name: labelOf(entry),
        maxAperture: lens?.maxAperture ?? null,
        zoom: lens ? lens.focalNativeMm[0] !== lens.focalNativeMm[1] : false,
      };
    });
    const shownBefore = figures.mtfShown ?? [];
    const earlierLenses = [...new Set(shownBefore.map(({ lensRef }) => lensRef).reverse())]
      .filter((ref) => !now.some((chart) => chart.lensRef === ref))
      .slice(0, EARLIER_MTF_LENSES);
    const grouping = now.length
      ? groupMtfCharts([...shownBefore.filter(({ lensRef }) => earlierLenses.includes(lensRef)), ...now])
      : undefined;
    const nowKeys = new Set(now.map((chart) => `${chart.lensRef}:${chart.image.id}`));
    figures.mtfShown = [...shownBefore.filter((chart) => !nowKeys.has(`${chart.lensRef}:${chart.image.id}`)), ...now];
    return grouping;
  };

  // One gear snapshot per request; a guest or a failed read marks nothing and never raises.
  const markOwned = async <T extends { id: string }>(lenses: T[]): Promise<(T & { owned?: true })[]> => {
    const gear = await data.gear().catch(() => null);
    const owned = new Set(gear?.known ? gear.lenses.flatMap((lens) => lens.ref ? [lens.ref] : []) : []);
    return lenses.map((lens) => owned.has(lensRef(lens.id)) ? { ...lens, owned: true } : lens);
  };

  // Best-effort count lookup: a missing or failing catalog DB leaves recall intact without counts.
  const loadCountsForRefs = async (refs: Iterable<string>): Promise<Map<string, number>> => {
    const ids = [...new Set([...refs].flatMap((ref) => {
      const full = contextRefs.get(ref);
      return full ? [full.id] : [];
    }))];
    if (ids.length === 0) {
      return new Map();
    }
    return data.reviewCounts(ids).catch(() => new Map<string, number>());
  };

  const withReviewCount = <T extends { ref: string }>(lens: T, counts: Map<string, number>): T & { reviewCount?: number } => {
    const id = contextRefs.get(lens.ref)?.id;
    const reviewCount = id ? counts.get(id) : undefined;
    return reviewCount && reviewCount > 0 ? { ...lens, reviewCount } : lens;
  };

  return {
    queryLenses: tool({
      description:
        "Find lenses by spec in the current mount only. Set hard constraints only for user requirements " +
        "(do not over-tighten aperture; pass focus:'auto' on the main query and batch an unrestricted one " +
        "when MF is relevant); omit or use null for unrestricted fields. Batch independent searches in one call, one query each.",
      inputSchema: z.object({
        queries: z
          .array(recallConstraintsSchema)
          .min(1)
          .max(4)
          .describe("Constraint sets, each recalled separately; results come back in the same order."),
      }),
      execute: async ({ queries }) => {
        const rawResults = queries.map(({ limit, ...constraints }) => {
          const maxCount = Math.min(limit ?? DEFAULT_RECALL_LIMIT, MAX_RECALL_LIMIT);
          return recallLenses(mount, locale, constraints, tBrand, maxCount);
        });
        const batchRefs = new Set<string>();
        for (const result of rawResults) {
          for (const lens of result.matches) {
            recalledRefs.add(lens.ref);
            batchRefs.add(lens.ref);
          }
          for (const { lens } of result.maybe) {
            recalledRefs.add(lens.ref);
            batchRefs.add(lens.ref);
          }
        }
        const counts = await loadCountsForRefs(batchRefs);
        return {
          results: rawResults.map((result) => {
            const enriched = {
              ...result,
              matches: result.matches.map((lens) => withReviewCount(lens, counts)),
              maybe: result.maybe.map((entry) => ({ ...entry, lens: withReviewCount(entry.lens, counts) })),
            };
            if (result.totalMatched === 0 && result.totalMaybe === 0) {
              return {
                ...enriched,
                note: `No catalogue lenses meet these constraints in ${mountLabel}. Say so. Do not relax explicit requirements without the user's agreement. If the user appears to mean a different mount, confirm that instead of searching wider.`,
              };
            }
            if (result.totalMatched > result.matches.length) {
              return {
                ...enriched,
                note: `Results are truncated (${result.matches.length} of ${result.totalMatched} shown; max ${MAX_RECALL_LIMIT} per query). Do not split filters across extra calls to enumerate every lens. Report totalMatched and use summary to describe the full lineup, show representative picks or a table, and offer to narrow down or link to the browse page.`,
              };
            }
            return enriched;
          }),
          note: QUERY_LENSES_NOTE,
          detailSpecsNote: RECALL_OMITTED_NOTE,
        };
      },
    }),

    searchLensByName: tool({
      description:
        "Look up the models or brands the user named, in the current mount only: one call for all of them. " +
        "Use queryLenses for spec searches.",
      inputSchema: z.object({
        queries: z
          .array(z.string())
          .min(1)
          .max(4)
          .describe(
            "One identifier per lens or brand, extracted from the request — a short name or number " +
              "token each, matched against a name index. Not a full sentence. Results come back in the same order.",
          ),
        limit: z.number().optional().describe("Max results per query (default 8)."),
      }),
      execute: async ({ queries, limit }) => {
        const index = buildLensSearchIndex(getLensesByMount(mount, locale));
        const batchRefs = new Set<string>();
        const raw = queries.map((query) => {
          const matches = searchLensIndex(index, query, limit ?? 8).map((lens) =>
            toRecalled(resolveLens(lens, locale, tBrand)),
          );
          for (const lens of matches) {
            recalledRefs.add(lens.ref);
            batchRefs.add(lens.ref);
          }
          return { query, matches };
        });
        const counts = await loadCountsForRefs(batchRefs);
        return {
          results: raw.map(({ query, matches }) => {
            const enriched = matches.map((lens) => withReviewCount(lens, counts));
            return enriched.length ? { query, matches: enriched } : {
              query,
              matches: enriched,
              note: `No name match in ${mountLabel}. This lookup does not search across mounts. If the name points to a different mount, confirm which one the user means.`,
            };
          }),
          detailSpecsNote: RECALL_OMITTED_NOTE,
        };
      },
    }),

    myFavorites: tool({
      description:
        "The lenses the user saved as favorites, newest first, on the current mount. Call it when the user " +
        "refers to lenses they favorited or saved. The refs work with every other tool, like a recall result.",
      inputSchema: z.object({}),
      execute: async () => {
        const ids = await data.favorites();
        // Unreachable through the sign-in gate, which pauses a guest's call until they sign in.
        if (ids === null) {
          throw new Error("The user is not signed in.");
        }
        const { lenses, otherMounts } = favoritesOnMount(ids, mount, locale);
        const raw = lenses.slice(0, DEFAULT_RECALL_LIMIT).map((lens) => toRecalled(resolveLens(lens, locale, tBrand)));
        for (const lens of raw) {
          recalledRefs.add(lens.ref);
        }
        const counts = await loadCountsForRefs(raw.map((lens) => lens.ref));
        const results = raw.map((lens) => withReviewCount(lens, counts));
        return { results, total: lenses.length, otherMounts, detailSpecsNote: RECALL_OMITTED_NOTE };
      },
    }),

    myGear: tool({
      description:
        "Read the user's current saved camera bodies and lenses, before gear-dependent advice or a new question " +
        "that needs their current profile. Earlier results may be stale. An empty profile is not an edit request.",
      inputSchema: z.object({}),
      execute: async () => {
        const gear = await data.gear();
        if (!gear.known && gear.reason !== "empty") {
          throw new Error(gear.reason === "guest" ? "The user is not signed in." : "The user's gear could not be read.");
        }
        const { bodies, lenses } = gear.known ? gear : { bodies: [], lenses: [] };
        for (const lens of lenses) {
          if (!lens.manual && lens.ref && contextRefs.has(lens.ref)) {recalledRefs.add(lens.ref);}
        }
        return { bodies, lenses };
      },
    }),

    lensDetails: tool({
      description: "Look up specs for recalled lenses.",
      inputSchema: z.object({
        lenses: z.array(z.object({
          ref: z.string().describe("Lens ref from an earlier recall result."),
        })).min(1).describe(`At most ${MAX_DETAIL_REFS} lenses are returned per call.`),
      }),
      execute: ({ lenses }) => {
        const { kept, notReturned } = capRefs(lenses.map(({ ref }) => ref), MAX_DETAIL_REFS);
        return {
          lenses: recalledLenses(kept).map((lens) => toDetailed(resolveLens(lens, locale, tBrand))),
          notInData: "For field performance and opinions, use lensReviews.",
          ...(notReturned ? { notReturned } : {}),
        };
      },
    }),

    inspectLensImages: tool({
      description:
        "Inspect product photos, MTF charts, or optical diagrams of recalled lenses for yourself without showing them to the user. " +
        "Renders nothing to the user. Use only when the user names specific lenses or explicitly asks about sharpness, edge quality, MTF, or optical construction — never for open-ended recommendations.",
      inputSchema: lensImagesInputSchema,
      execute: ({ lenses }) => {
        const { selectedImages, lensOutputs, notReturned } = collectLensImages(lenses);
        for (const entry of selectedImages) {
          inspectedRefs.add(entry.imageRef);
        }
        const grouping = recordAndGroupMtf(selectedImages, lensOutputs, ({ imageRef }) => `${imageRef} (inspected)`);
        return {
          lenses: lensOutputs,
          inspectedImages: selectedImages,
          ...grouping,
          ...(notReturned ? { notReturned } : {}),
        };
      },
      toModelOutput: ({ output }) => {
        const { inspectedImages, ...details } = output;
        const hasMtf = inspectedImages.some(({ image }) => image.role === "mtf");
        const metadata = {
          ...details,
          inspectedImages: inspectedImages.map(({ imageRef }) => imageRef),
          visibilityNote: "These images are for your reading only and were NOT shown to the user. Pass refs to showLensImages only when showing the image directly helps the user.",
          ...(hasMtf ? {
            mtfNote: output.mtfGroups
              ? `${MTF_READING} mtfGroups governs how the charts may be compared: values within a group as its level allows, only curve shapes between groups.`
              : `${MTF_READING} If a chart does not state its test conditions, say so when it affects the answer.`,
          } : {}),
        };
        if (!inspectedImages.length) {
          return { type: "text", value: JSON.stringify(metadata) };
        }
        return {
          type: "content",
          value: [
            { type: "text", text: JSON.stringify(metadata) },
            ...inspectedImages.flatMap(({ imageRef, src }) => [
              { type: "text" as const, text: `Image ${imageRef}:` },
              { type: "file" as const, mediaType: "image/webp", data: { type: "url" as const, url: new URL(src) }, providerOptions: IMAGE_READING_OPTIONS },
            ]),
          ],
        };
      },
    }),

    showLensImages: tool({
      description:
        "Show product photos, MTF charts, or optical diagrams of recalled lenses to the user (numbered as figures). " +
        "Use only when the user asks to see images, charts, or diagrams, or compares sharpness or edge quality of named lenses. Use inspectLensImages when you only need to inspect them yourself.",
      inputSchema: showLensImagesInputSchema,
      execute: ({ intro, lenses }) => {
        const lead = intro?.trim();
        const { selectedImages, lensOutputs, notReturned } = collectLensImages(lenses);
        const alreadyReadRefs = selectedImages
          .filter(({ imageRef }) => inspectedRefs.has(imageRef))
          .map(({ imageRef }) => imageRef);
        for (const entry of selectedImages) {
          inspectedRefs.add(entry.imageRef);
        }
        const labelled = selectedImages.map((entry) => {
          const figure = figures.next++;
          return { ...entry, figure, figureLabel: figureLabel(locale, figure) };
        });
        const grouping = recordAndGroupMtf(labelled, lensOutputs, ({ figureLabel: name }) => name);
        return {
          ...(lead ? { intro: lead } : {}),
          lenses: lensOutputs,
          displayImages: labelled,
          ...grouping,
          ...(alreadyReadRefs.length ? { alreadyReadRefs } : {}),
          ...(notReturned ? { notReturned } : {}),
        };
      },
      toModelOutput: ({ output }) => {
        const { intro, displayImages, alreadyReadRefs, ...details } = output;
        const alreadyReadSet = new Set(alreadyReadRefs ?? []);
        const unreadImages = displayImages.filter(({ imageRef }) => !alreadyReadSet.has(imageRef));
        const hasMtf = displayImages.some(({ image }) => image.role === "mtf");
        const presentation = {
          galleries: groupLensImages(displayImages).map(([preview, ...rest]) => ({
            lensRef: preview.lensRef,
            role: preview.image.role,
            preview: preview.imageRef,
            imageCount: rest.length + 1,
          })),
        };
        const metadata = {
          ...(intro ? { introNote: leadModelNote(intro, "the images", "The user already read it; do not repeat it.") } : {}),
          ...details,
          presentation,
          imagesForReading: unreadImages.map(({ imageRef }) => imageRef),
          ...(displayImages.some(({ figureLabel }) => figureLabel) ? {
            shownImages: displayImages.map(({ figureLabel, imageRef }) => ({ figure: figureLabel, imageRef })),
            figureNote: "The user sees each shown image with its figure label. Refer to shown images by that label, e.g. in prose, not by imageRef.",
          } : {}),
          ...(hasMtf ? {
            mtfNote: output.mtfGroups
              ? `${MTF_READING} mtfGroups governs how the charts may be compared: values within a group as its level allows, only curve shapes between groups.`
              : `${MTF_READING} If a chart does not state its test conditions, say so when it affects the answer.`,
          } : {}),
        };
        if (!unreadImages.length) {
          return { type: "text", value: JSON.stringify(metadata) };
        }
        return {
          type: "content",
          value: [
            { type: "text", text: JSON.stringify(metadata) },
            ...unreadImages.flatMap(({ imageRef, src, figureLabel }) => [
              { type: "text" as const, text: figureLabel ? `Image ${figureLabel} (${imageRef}):` : `Image ${imageRef}:` },
              { type: "file" as const, mediaType: "image/webp", data: { type: "url" as const, url: new URL(src) }, providerOptions: IMAGE_READING_OPTIONS },
            ]),
          ],
        };
      },
    }),

    queryBodies: tool({
      description:
        "Fujifilm camera bodies by spec, or by name when `names` is set. Every filter is a hard constraint, " +
        "so set one only for a requirement the request makes. Renders nothing to the user.",
      inputSchema: bodyQuerySchema,
      execute: (query) => ({ ...queryBodies(query, mount), note: BODIES_NOTE }),
    }),

    lensReviews: tool({
      description:
        "What published reviews say about lenses already in hand, by ref: image quality, focusing, handling, " +
        "build. Call it before describing how a lens performs. Renders nothing to the user.",
      inputSchema: z.object({
        refs: z
          .array(z.string())
          .min(1)
          .describe(
            `Lens refs, each from a prior queryLenses/searchLensByName/myFavorites/myGear result. At most ${MAX_REVIEW_REFS} are returned per call.`,
          ),
        aspects: z
          .array(z.enum(REVIEW_ASPECTS))
          .nullish()
          .describe("Only these aspects; leave out or null for all."),
      }),
      execute: async ({ refs, aspects }) => {
        const { kept, notReturned } = capRefs(refs, MAX_REVIEW_REFS);
        const lenses = recalledLenses(kept);
        const reviews = await data.reviews(lenses.map((lens) => lens.id));
        return {
          lenses: lenses.map((lens) => {
            const found = reviews.get(lens.id);
            // Stored source ids abbreviate the site's name, so the model could guess one it was never given.
            const ref = (id: string) => sourceRef(lens.id, id);
            const claims = (found?.claims ?? [])
              .filter((claim) => !aspects?.length || aspects.includes(claim.aspect))
              .map(withoutChinese)
              .map((claim) => ({
                ...claim,
                sources: claim.sources.map(ref),
                ...(claim.details
                  ? { details: claim.details.map((detail) => ({ ...withoutChinese(detail), id: ref(detail.id) })) }
                  : {}),
                ...(claim.staleness ? { staleness: claim.staleness.map((entry) => ({ ...entry, id: ref(entry.id) })) } : {}),
              }));
            const cited = new Set(
              claims.flatMap((claim) => [...claim.sources, ...(claim.details ?? []).map((detail) => detail.id)]),
            );
            return {
              ref: lensRef(lens.id),
              name: resolveLens(lens, locale, tBrand).name,
              claims,
              sources: (found?.sources ?? [])
                .map((source) => ({ ...source, id: ref(source.id) }))
                .filter((source) => cited.has(source.id)),
            };
          }),
          note: REVIEWS_NOTE,
          ...(notReturned ? { notReturned } : {}),
        };
      },
    }),

    recommendLenses: tool({
      description:
        "Present the strongest primary picks as a grid of recommendation cards (aim for 2–3, max 6, ordered best-first). Pass an " +
        "intro framing the recommendation above the cards, plus each lens's ref from a prior queryLenses/searchLensByName/myFavorites/myGear " +
        "result and its reason, which is shown on the lens's card. Mention secondary options inline in prose instead of overcrowding cards.",
      inputSchema: z.object({
        intro: introField(true),
        picks: z
          .array(
            z.object({
              ref: z.string().describe("The lens ref from a prior tool result."),
              reason: z
                .string()
                .describe(
                  "The lens's case, shown on its card, in the user's language: one concise sentence " +
                    "on what it's good for and its main trade-off.",
                ),
            }),
          )
          .min(1)
          .max(6),
      }),
      execute: ({ intro, picks }) => {
        const { recommendations } = recommendLenses(mount, locale, picks, tBrand, recalledRefs);
        return markOwned(recommendations).then((marked) => ({ intro: intro.trim(), recommendations: marked }));
      },
      // The model already has these specs; it gets the refs back so its prose can link them.
      // Requires passing this same ToolSet to convertToModelMessages.
      toModelOutput: ({ output }) => {
        const intro = (output as { intro?: string }).intro;
        return {
          type: "text",
          value: leadModelNote(
            intro,
            "cards",
            `Rendered ${output.recommendations.length} recommendation card(s) to the user, for: ` +
              output.recommendations.map((rec) => lensRef(rec.id) + (rec.owned ? " (already owned)" : "")).join(", ") +
              ". The user already read the intro and each card's reason; follow directly with cross-lens trade-offs and a conclusion without repeating the intro or restating each card as a bullet list. Link every lens you name in prose as [Lens Name](lens:ref).",
          ),
        };
      },
    }),

    listLenses: tool({
      description:
        "Lay out already-recalled lenses as a spec table; their names link to each lens's " +
        "page. Use lensConfiguration for element and group counts or special glass. Pass recalled refs.",
      inputSchema: z.object({
        intro: introField(false),
        refs: z
          .array(z.string())
          .min(1)
          .describe("Lens refs to table, in the order to show them, each from a prior tool result."),
        columns: z
          .array(z.enum(LENS_TABLE_COLUMNS))
          .optional()
          .describe(
            "Spec columns to place beside the name, in order — the ones that answer the " +
              "user's question. Defaults to equivalent focal length, weight, and price.",
          ),
      }),
      execute: ({ intro, refs, columns }) => {
        const table = listLenses(mount, locale, refs, columns, intro, tBrand, recalledRefs);
        return markOwned(table.lenses).then((lenses) => ({ ...table, lenses }));
      },
      toModelOutput: ({ output }) => {
        const labels = tableLabelsForLocale(locale);
        // Compatibility: stored tables hold the intro as `caption` (see leadOf).
        const stored = output as { intro?: string; caption?: string | null };
        const intro = stored.intro ?? stored.caption;
        const visibleColumns = filterSupportedTableColumns(output.columns);
        return {
        type: "text",
        value: JSON.stringify({ presentation: {
          ...(intro ? { introNote: leadModelNote(intro, "the table", "The user already read it; do not repeat it.") } : {}),
          table: {
            lensRefs: output.lenses.map((lens) => lensRef(lens.id)),
            columns: visibleColumns,
            // What each cell shows the user, so the model never writes prose that contradicts the table.
            lenses: output.lenses.map((lens) => ({
              ref: lensRef(lens.id),
              name: lens.name,
              ...(lens.owned ? { owned: true } : {}),
              values: Object.fromEntries(visibleColumns.map((column) => [column, LENS_TABLE_RENDERERS[column](lens, labels) ?? labels.na])),
            })),
          },
        } }),
        };
      },
    }),

    prepareFeedback: tool({
      description:
        "Prepare an editable feedback card for an Atlens issue, suggestion, missing lens, or data correction. " +
        "Use when the user asks to give feedback, or a concrete site issue remains after helping. Does not submit feedback.",
      inputSchema: prepareFeedbackInputSchema,
      execute: (input) => {
        const lens = input.lensRef ? recalledLenses([input.lensRef])[0] : undefined;
        return prepareFeedback(input, lens, locale, lens ? tBrand(lens.brand) : "");
      },
      toModelOutput: () => ({ type: "text", value: "Displayed an editable feedback draft. Nothing has been submitted. The user may submit it or continue chatting." }),
    }),

    readSpecGuide: tool({
      description:
        "Read the guide to interpreting Atlens spec fields and lens model names; " +
        "read it before explaining what a spec value means or what a code in a lens name stands for.",
      inputSchema: z.object({}),
      execute: () => ({ text: fillUiStrings(SPEC_GUIDE.text, locale) }),
    }),

    siteInfo: tool({
      description:
        "Facts about Atlens and about you — the only source for answering questions about the site or Iris. " +
        "Ask for every topic the question touches in one call.",
      inputSchema: z.object({
        topics: z
          .array(z.enum(SITE_TOPICS))
          .min(1)
          .describe(
            "Topic guide: " +
              "usage = site pages & UI features (filters, lens pages, photos/lightbox, per-lens MTF charts & optical diagrams, review summaries, compare page, mount switcher, PWA, sharing — NOT AI quota or analytics); " +
              "charts = cross-brand catalog overview charts only (timeline, weight ladder, brand lineups — NOT per-lens MTF charts); " +
              "collections = curated thematic lens lists (NOT user favorites); " +
              "brands = per-brand showcase pages on the current mount (for brand/mount coverage & plans, also ask data/project); " +
              "askIris = Iris capabilities, feedback drafts, AI model policy, chat retention/training, daily turn limits/quota; " +
              "account = sign-in, favorites, saved gear, conversation sync, account deletion; " +
              "data = spec sources, pipeline, update cadence, accuracy, brand/mount coverage; " +
              "prices = price sampling & store links; " +
              "privacy = cookies, analytics, storage; " +
              "project = author, former name, launch, license, contact, roadmap; " +
              "story = origin, built-with-AI, Iris mascot/kinematics; " +
              "business = free/no-ads, costs, donations, affiliate independence.",
          ),
      }),
      execute: ({ topics }) => ({ topics: siteFacts(topics, locale, mount) }),
    }),

    // A client tool: the browser shows the gear card and returns what the user did.
    [ASK_FOR_GEAR]: tool({
      description:
        "Show the gear editor when the user asks to add or change gear, or a myGear result is empty and " +
        "the recommendation needs gear details. Prefill names the user supplied. Wait for saved, skipped, or " +
        "not_signed_in. Saved names confirm the edit, not a complete profile; read myGear when those facts are needed. " +
        "After a skip or sign-in refusal, continue without another card.",
      inputSchema: gearRequestInputSchema,
      outputSchema: gearRequestOutputSchema,
    }),

    // A client tool: the browser shows the choice card and returns the picks.
    [ASK_CHOICES]: tool({
      description:
        "Ask 1–2 short questions (at most 3) as option chips; set multiple where several can apply. " +
        "The card adds its own free-text option. The turn waits for the result: answered (picked per " +
        "question, empty where the user left a group alone) or skipped. Put the questions in the card " +
        "only, not in your text.",
      inputSchema: choiceRequestInputSchema,
      outputSchema: choiceRequestOutputSchema,
    }),
  };
}
