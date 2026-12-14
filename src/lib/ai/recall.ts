import {
  classifyFocusMotor,
  isZoom,
  leadingValue,
  lensHasFeature,
  sortLenses,
  type FilterFeatureKey,
  type FocusMotorClass,
  type SortKey,
} from "@/lib/lens/lens";
import { focalEquiv, lensDisplayName } from "@/lib/lens/format";
import { getLensesByMount } from "@/lib/lens/data";
import { lensRef, buildRefIndex } from "@/lib/ai/lens-ref";
import { deriveSpecialty } from "@/lib/lens/specialty";
import { pickPriceEntry } from "@/lib/lens/pricing";
import { SPEC_NA } from "@/lib/types";
import type { ApertureValue, Lens, Mount, OpticalTrait } from "@/lib/types";

// Hidden unless named in `opticalTraits`. Macro is absent: a macro lens is a valid everyday pick.
const SPECIALTY_TRAITS: readonly OpticalTrait[] = [
  "fisheye",
  "tilt",
  "shift",
  "anamorphic",
  "probe",
];

export type SortField =
  | "reach"
  | "wideEnd"
  | "weightG"
  | "maxAperture"
  | "length"
  | "price"
  | "magnification"
  | "minFocusDistance"
  | "zoomRatio"
  | "releaseYear";

// Direction is baked into each name: with a separate direction parameter the model asked for
// "most versatile" as zoomRatio ascending and got the least versatile lenses.
export const RECALL_SORTS = {
  widest: ["wideEnd", "asc"],
  longestReach: ["reach", "desc"],
  lightest: ["weightG", "asc"],
  heaviest: ["weightG", "desc"],
  fastest: ["maxAperture", "asc"],
  mostCompact: ["length", "asc"],
  cheapest: ["price", "asc"],
  priciest: ["price", "desc"],
  mostMagnification: ["magnification", "desc"],
  closestFocus: ["minFocusDistance", "asc"],
  widestZoomRange: ["zoomRatio", "desc"],
  newest: ["releaseYear", "desc"],
  oldest: ["releaseYear", "asc"],
} as const satisfies Record<string, readonly [SortField, "asc" | "desc"]>;

export type RecallSort = keyof typeof RECALL_SORTS;
export const RECALL_SORT_NAMES = Object.keys(RECALL_SORTS) as [RecallSort, ...RecallSort[]];

const DEFAULT_SORT: RecallSort = "widest";

export const LENS_TABLE_COLUMNS = [
  "focalEquiv",
  "focalNative",
  "aperture",
  "weight",
  "price",
  "magnification",
  "minFocusDistance",
  "focus",
  "apertureRing",
  "wr",
  "filterThread",
  "length",
  "ois",
  "releaseYear",
  "lensConfiguration",
  "apertureBladeCount",
  "minAperture",
  "maxTStop",
  "minTStop",
  "dimensions",
  "focusMotor",
  "lensMaterial",
] as const;
export type LensTableColumn = (typeof LENS_TABLE_COLUMNS)[number];

// Aperture is already in the lens name, the first column.
const DEFAULT_TABLE_COLUMNS: LensTableColumn[] = ["focalEquiv", "weight", "price"];

// Absent and null both leave an axis unrestricted: strict tool calling sends null for an unset field.
export interface LensConstraints {
  brands?: string[] | null;
  type?: "prime" | "zoom" | null;
  focus?: "auto" | "manual" | null;
  usage?: "photo" | "cine" | null;
  features?: FilterFeatureKey[] | null;
  opticalTraits?: OpticalTrait[] | null;
  // Focal fields are native mm, the number printed on the lens.
  coversFocals?: number[] | null;
  focalWithin?: { min?: number | null; max?: number | null } | null;
  minReach?: number | null;
  maxWide?: number | null;
  maxWeightG?: number | null;
  maxLengthMm?: number | null;
  maxApertureF?: { wide?: number | null; tele?: number | null } | null;
  // In the locale's currency (zh → CNY, en → USD).
  maxPrice?: number | null;
  minMagnification?: number | null;
  maxMinFocusDistanceCm?: number | null;
  minApertureBladeCount?: number | null;
  minReleaseYear?: number | null;
  filterMm?: number | null;
  focusMotorClasses?: FocusMotorClass[] | null;
  sortBy?: RecallSort | null;
}

// officialLink, both angle-of-view forms, and compatibleMounts are left out: nothing read
// them, and they were a fifth of the payload the model re-reads on every step.
export type ResolvedLens = Pick<
  Lens,
  | "id"
  | "mount"
  | "generation"
  | "minAperture"
  | "maxTStop"
  | "minTStop"
  | "apertureBladeCount"
  | "apertureRing"
  | "af"
  | "focusMotor"
  | "internalFocusing"
  | "minFocusDistance"
  | "ois"
  | "oisStops"
  | "wr"
  | "powerZoom"
  | "internalZoom"
  | "diameterMm"
  | "length"
  | "filterMm"
  | "lensMaterial"
  | "lensConfiguration"
  | "releaseYear"
  | "accessories"
  | "fieldNotes"
> & {
  // Raw brand/series/model are not exposed, so the model cannot reassemble names inconsistently.
  name: string;
  focalNativeMm: [number, number];
  focalEquivMm: [number, number];
  maxAperture: ApertureValue | null;
  weightG: number | null;
  magnification: number | null;
  opticalTraits: OpticalTrait[];
  isCine: boolean;
  // sampledAt and source tell the model this is a sample, not a live quote.
  price: {
    amount: number;
    currency: "CNY" | "USD";
    condition: "new" | "used";
    sampledAt: string;
    source: string;
  } | null;
};

// Every recalled lens is re-read on each later step, so the long tail is left to lensDetails.
export type RecalledLens = Pick<
  ResolvedLens,
  | "name"
  | "mount"
  | "focalNativeMm"
  | "focalEquivMm"
  | "maxAperture"
  | "weightG"
  | "length"
  | "price"
  | "af"
  | "ois"
  | "oisStops"
  | "wr"
  | "apertureRing"
  | "magnification"
  | "minFocusDistance"
  | "opticalTraits"
  | "isCine"
  | "releaseYear"
> & { ref: string; reviewCount?: number };

export function toRecalled(lens: ResolvedLens): RecalledLens {
  return {
    // Never the id as well: the model extends patterned ids into lenses it never recalled.
    ref: lensRef(lens.id),
    name: lens.name,
    mount: lens.mount,
    focalNativeMm: lens.focalNativeMm,
    focalEquivMm: lens.focalEquivMm,
    maxAperture: lens.maxAperture,
    weightG: lens.weightG,
    length: lens.length,
    price: lens.price,
    af: lens.af,
    ois: lens.ois,
    oisStops: lens.oisStops,
    wr: lens.wr,
    apertureRing: lens.apertureRing,
    magnification: lens.magnification,
    minFocusDistance: lens.minFocusDistance,
    opticalTraits: lens.opticalTraits,
    isCine: lens.isCine,
    releaseYear: lens.releaseYear,
  };
}

type OmittedFromRecall = Exclude<keyof ResolvedLens, keyof RecalledLens | "id">;

// Listed by hand because types cannot be enumerated; the type argument fails to compile if a field
// joins or leaves the gap between ResolvedLens and RecalledLens without this list following.
const OMITTED_FROM_RECALL = (<L extends OmittedFromRecall[]>(fields: L & ([Exclude<OmittedFromRecall, L[number]>] extends [never] ? unknown : never)) => fields)([
  "generation",
  "minAperture",
  "maxTStop",
  "minTStop",
  "apertureBladeCount",
  "focusMotor",
  "internalFocusing",
  "powerZoom",
  "internalZoom",
  "diameterMm",
  "filterMm",
  "lensMaterial",
  "lensConfiguration",
  "accessories",
  "fieldNotes",
]);

/** Sent with every recall result: a key missing from a recalled lens is not a gap in the catalogue. */
export const RECALL_OMITTED_NOTE =
  `Recalled lenses leave out these detail specs: ${[...OMITTED_FROM_RECALL].sort().join(", ")}. ` +
  "Get them with lensDetails. In any record, null means the catalogue holds no value.";

export type DetailedLens = Omit<ResolvedLens, "id"> & { ref: string };

export function toDetailed(lens: ResolvedLens): DetailedLens {
  const { id, ...rest } = lens;
  return { ref: lensRef(id), ...rest };
}

/** `owned` marks a lens in the user's saved gear; the cards and tables do not render it yet. */
export type Recommendation = ResolvedLens & { reason: string; owned?: boolean };

// A "56" request still catches a 55mm lens.
const FOCAL_MATCH_TOLERANCE = 0.1;

export interface RecallSummary {
  primes: number;
  zooms: number;
  brands: Record<string, number>;
  focalMinMm: number | null;
  focalMaxMm: number | null;
}

export interface RecallResult {
  matches: RecalledLens[];
  maybe: { lens: RecalledLens; missingFields: string[] }[];
  totalMatched: number;
  totalMaybe: number;
  /** Brands behind every "maybe" lens, not only the capped list: the reason a field is missing is often a whole brand. */
  maybeBrands: string[];
  /** Present only when matches are truncated beyond `maxCount`, summarizing the full matched set. */
  summary?: RecallSummary;
}

function summarizeMatched(lenses: Lens[], tBrand: (brand: string) => string): RecallSummary {
  let primes = 0;
  let zooms = 0;
  let focalMinMm: number | null = null;
  let focalMaxMm: number | null = null;
  const brandCounts = new Map<string, number>();

  for (const lens of lenses) {
    if (isZoom(lens)) {
      zooms++;
    } else {
      primes++;
    }
    const brand = tBrand(lens.brand);
    brandCounts.set(brand, (brandCounts.get(brand) ?? 0) + 1);
    focalMinMm = focalMinMm === null ? lens.focalLengthMin : Math.min(focalMinMm, lens.focalLengthMin);
    focalMaxMm = focalMaxMm === null ? lens.focalLengthMax : Math.max(focalMaxMm, lens.focalLengthMax);
  }

  const brands = Object.fromEntries(
    [...brandCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  );
  return { primes, zooms, brands, focalMinMm, focalMaxMm };
}

type Verdict =
  | { kind: "match" }
  | { kind: "exclude" }
  | { kind: "maybe"; missingFields: string[] };

const EXCLUDE: Verdict = { kind: "exclude" };

// Models often send display names ("brightin star", "sg-image", "voigtländer") while catalog keys are compact ASCII slugs.
function normalizeBrandKey(brand: string): string {
  return brand.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function evaluate(lens: Lens, c: LensConstraints, locale: string, brandKeys?: ReadonlySet<string>): Verdict {
  if (brandKeys?.size && !brandKeys.has(normalizeBrandKey(lens.brand))) {
    return EXCLUDE;
  }
  if (c.type && c.type !== (isZoom(lens) ? "zoom" : "prime")) {
    return EXCLUDE;
  }
  if (c.focus === "auto" && !lens.af) {
    return EXCLUDE;
  }
  if (c.focus === "manual" && lens.af) {
    return EXCLUDE;
  }

  const { isCine, opticalTraits } = deriveSpecialty(lens);
  const usage = c.usage ?? "photo";
  if (usage === "photo" && isCine) {
    return EXCLUDE;
  }
  if (usage === "cine" && !isCine) {
    return EXCLUDE;
  }

  const requested = c.opticalTraits ?? [];
  if (requested.length && !requested.some((t) => opticalTraits.includes(t))) {
    return EXCLUDE;
  }
  for (const trait of opticalTraits) {
    if (SPECIALTY_TRAITS.includes(trait) && !requested.includes(trait)) {
      return EXCLUDE;
    }
  }

  if (c.features?.length) {
    for (const field of c.features) {
      if (!lensHasFeature(lens, field)) {
        return EXCLUDE;
      }
    }
  }

  // Native, not equivalent: crop-factor rounding made a 56mm prime miss an "85 equiv" request.
  const nativeMin = lens.focalLengthMin;
  const nativeMax = lens.focalLengthMax;
  if (c.coversFocals?.length) {
    for (const point of c.coversFocals) {
      if (!(nativeMin * (1 - FOCAL_MATCH_TOLERANCE) <= point && point <= nativeMax * (1 + FOCAL_MATCH_TOLERANCE))) {
        return EXCLUDE;
      }
    }
  }
  if (c.focalWithin) {
    const { min: lo, max: hi } = c.focalWithin;
    if (lo != null && nativeMin < lo) {
      return EXCLUDE;
    }
    if (hi != null && nativeMax > hi) {
      return EXCLUDE;
    }
  }
  if (c.minReach != null && nativeMax < c.minReach * (1 - FOCAL_MATCH_TOLERANCE)) {
    return EXCLUDE;
  }
  if (c.maxWide != null && nativeMin > c.maxWide * (1 + FOCAL_MATCH_TOLERANCE)) {
    return EXCLUDE;
  }

  if (c.maxLengthMm != null && lens.length.mm > c.maxLengthMm) {
    return EXCLUDE;
  }

  const missingFields: string[] = [];

  if (c.filterMm != null) {
    if (lens.filterMm == null) {
      missingFields.push("filterMm");
    } else if (lens.filterMm === SPEC_NA || lens.filterMm !== c.filterMm) {
      return EXCLUDE;
    }
  }

  if (c.focusMotorClasses?.length) {
    if (!lens.af || lens.focusMotor === SPEC_NA) {
      return EXCLUDE;
    }
    const motor = classifyFocusMotor(lens);
    if (!motor) {
      missingFields.push("focusMotor");
    } else if (!c.focusMotorClasses.includes(motor)) {
      return EXCLUDE;
    }
  }

  if (c.maxWeightG != null) {
    const weight = leadingValue(lens.weightG);
    if (weight == null) {
      missingFields.push("weightG");
    } else if (weight > c.maxWeightG) {
      return EXCLUDE;
    }
  }

  if (c.maxApertureF) {
    if (lens.maxAperture == null) {
      missingFields.push("maxAperture");
    } else {
      const [wideF, teleF] = apertureEnds(lens.maxAperture);
      if (c.maxApertureF.wide != null && wideF > c.maxApertureF.wide) {
        return EXCLUDE;
      }
      if (c.maxApertureF.tele != null && teleF > c.maxApertureF.tele) {
        return EXCLUDE;
      }
    }
  }

  if (c.maxPrice != null) {
    const selection = pickPriceEntry(lens.pricing, locale);
    if (!selection) {
      missingFields.push("price");
    } else if (selection.entry.price > c.maxPrice) {
      return EXCLUDE;
    }
  }

  if (c.minMagnification != null) {
    const mag = lens.maxMagnification?.value;
    if (mag == null) {
      missingFields.push("maxMagnification");
    } else if (mag < c.minMagnification) {
      return EXCLUDE;
    }
  }

  if (c.maxMinFocusDistanceCm != null) {
    const mfdCm = shortestFocusDistanceCm(lens);
    if (mfdCm == null) {
      missingFields.push("minFocusDistance");
    } else if (mfdCm > c.maxMinFocusDistanceCm) {
      return EXCLUDE;
    }
  }

  if (c.minApertureBladeCount != null) {
    const blades = lens.apertureBladeCount;
    if (blades == null) {
      missingFields.push("apertureBladeCount");
    } else if (blades === SPEC_NA || blades < c.minApertureBladeCount) {
      return EXCLUDE;
    }
  }

  if (c.minReleaseYear != null) {
    if (lens.releaseYear == null) {
      missingFields.push("releaseYear");
    } else if (lens.releaseYear < c.minReleaseYear) {
      return EXCLUDE;
    }
  }

  return missingFields.length > 0 ? { kind: "maybe", missingFields } : { kind: "match" };
}

function apertureEnds(value: ApertureValue): [number, number] {
  return Array.isArray(value) ? [value[0], value[1]] : [value, value];
}

function shortestFocusDistanceCm(lens: Lens): number | null {
  const mfd = lens.minFocusDistance;
  if (!mfd) {
    return null;
  }
  return mfd.macro ? Math.min(mfd.normal.cm, mfd.macro.cm) : mfd.normal.cm;
}

const DELEGATED_SORTS = new Set<SortField>(["weightG", "maxAperture", "length"]);

function recallComparable(lens: Lens, key: SortField, locale: string): number | null {
  switch (key) {
    case "reach":
      return focalEquiv(lens.focalLengthMax, lens.mount);
    case "wideEnd":
      return focalEquiv(lens.focalLengthMin, lens.mount);
    case "zoomRatio":
      return lens.focalLengthMax / lens.focalLengthMin;
    case "price":
      return pickPriceEntry(lens.pricing, locale)?.entry.price ?? null;
    case "magnification":
      return lens.maxMagnification?.value ?? null;
    case "minFocusDistance":
      return shortestFocusDistanceCm(lens);
    case "releaseYear":
      return lens.releaseYear ?? null;
    default:
      return null;
  }
}

// The sorts some lenses cannot be ranked by, and the field name a "maybe" reports for each.
const SORT_MISSING_FIELD: Partial<Record<SortField, string>> = {
  price: "price",
  magnification: "maxMagnification",
  minFocusDistance: "minFocusDistance",
  releaseYear: "releaseYear",
};

function sortRecalled(
  lenses: Lens[],
  key: SortField,
  dir: "asc" | "desc",
  locale: string,
): Lens[] {
  if (DELEGATED_SORTS.has(key)) {
    return sortLenses(lenses, key as SortKey, dir);
  }
  return [...lenses].sort((a, b) => {
    const va = recallComparable(a, key, locale);
    const vb = recallComparable(b, key, locale);
    if (va === null) {
      return vb === null ? 0 : 1;
    }
    if (vb === null) {
      return -1;
    }
    const delta = va - vb;
    return dir === "desc" ? -delta : delta;
  });
}

export function resolveLens(
  lens: Lens,
  locale: string,
  tBrand: (brand: string) => string,
): ResolvedLens {
  const selection = pickPriceEntry(lens.pricing, locale);
  const { isCine, opticalTraits } = deriveSpecialty(lens);

  return {
    id: lens.id,
    mount: lens.mount,
    name: lensDisplayName(tBrand(lens.brand), lens.series, lens.model),
    generation: lens.generation,
    focalNativeMm: [lens.focalLengthMin, lens.focalLengthMax],
    focalEquivMm: [
      focalEquiv(lens.focalLengthMin, lens.mount),
      focalEquiv(lens.focalLengthMax, lens.mount),
    ],
    maxAperture: lens.maxAperture ?? null,
    minAperture: lens.minAperture,
    maxTStop: lens.maxTStop,
    minTStop: lens.minTStop,
    apertureBladeCount: lens.apertureBladeCount,
    apertureRing: lens.apertureRing,
    af: lens.af,
    focusMotor: lens.focusMotor,
    internalFocusing: lens.internalFocusing,
    minFocusDistance: lens.minFocusDistance,
    magnification: lens.maxMagnification?.value ?? null,
    ois: lens.ois,
    oisStops: lens.oisStops,
    wr: lens.wr,
    powerZoom: lens.powerZoom,
    internalZoom: lens.internalZoom,
    weightG: leadingValue(lens.weightG) ?? null,
    diameterMm: lens.diameterMm,
    length: lens.length,
    filterMm: lens.filterMm,
    lensMaterial: lens.lensMaterial,
    lensConfiguration: lens.lensConfiguration,
    opticalTraits,
    isCine,
    releaseYear: lens.releaseYear,
    accessories: lens.accessories,
    fieldNotes: lens.fieldNotes,
    price: selection
      ? {
          amount: selection.entry.price,
          currency: selection.entry.currency,
          condition: selection.condition,
          sampledAt: selection.entry.sampledAt,
          source: selection.entry.source,
        }
      : null,
  };
}

export function recallFromLenses(
  lenses: readonly Lens[],
  locale: string,
  constraints: LensConstraints,
  tBrand: (brand: string) => string,
  maxCount: number,
): RecallResult {
  const matched: Lens[] = [];
  const maybe: { lens: Lens; missingFields: string[] }[] = [];
  const brandKeys = constraints.brands?.length
    ? new Set(constraints.brands.map(normalizeBrandKey))
    : undefined;

  for (const lens of lenses) {
    const verdict = evaluate(lens, constraints, locale, brandKeys);
    if (verdict.kind === "match") {
      matched.push(lens);
    } else if (verdict.kind === "maybe") {
      maybe.push({ lens, missingFields: verdict.missingFields });
    }
  }

  const [key, dir] = RECALL_SORTS[constraints.sortBy ?? DEFAULT_SORT];
  // A lens with nothing to sort by cannot be ranked, so it is a "maybe" like one a filter cannot judge.
  const sortField = SORT_MISSING_FIELD[key];
  const ranked: Lens[] = [];
  for (const lens of matched) {
    if (sortField && recallComparable(lens, key, locale) === null) {
      maybe.push({ lens, missingFields: [sortField] });
    } else {
      ranked.push(lens);
    }
  }
  if (sortField) {
    for (const entry of maybe) {
      if (recallComparable(entry.lens, key, locale) === null && !entry.missingFields.includes(sortField)) {
        entry.missingFields.push(sortField);
      }
    }
  }
  const sortedMatched = sortRecalled(ranked, key, dir, locale);
  const sortedMaybe = sortRecalled(
    maybe.map((m) => m.lens),
    key,
    dir,
    locale,
  );
  const missingById = new Map(maybe.map((m) => [m.lens.id, m.missingFields]));

  return {
    matches: sortedMatched.slice(0, maxCount).map((lens) => toRecalled(resolveLens(lens, locale, tBrand))),
    maybe: sortedMaybe.slice(0, maxCount).map((lens) => ({
      lens: toRecalled(resolveLens(lens, locale, tBrand)),
      missingFields: missingById.get(lens.id) ?? [],
    })),
    totalMatched: ranked.length,
    totalMaybe: maybe.length,
    maybeBrands: [...new Set(maybe.map((m) => tBrand(m.lens.brand)))],
    ...(ranked.length > maxCount ? { summary: summarizeMatched(ranked, tBrand) } : {}),
  };
}

export function recallLenses(
  mount: Mount,
  locale: string,
  constraints: LensConstraints,
  tBrand: (brand: string) => string,
  maxCount: number,
): RecallResult {
  return recallFromLenses(getLensesByMount(mount, locale), locale, constraints, tBrand, maxCount);
}

export function recommendLenses(
  mount: Mount,
  locale: string,
  picks: { ref: string; reason: string }[],
  tBrand: (brand: string) => string,
  recalledRefs: Set<string>,
): { recommendations: Recommendation[] } {
  const byRef = buildRefIndex(getLensesByMount(mount, locale));
  // The SDK returns a throw to the model as a tool error, so it recalls the lens and retries.
  const resolve = (picks: { ref: string; reason: string }[]) =>
    picks.map((pick) => {
      if (!recalledRefs.has(pick.ref)) {
        throw new Error(
          `Lens ref "${pick.ref}" was not returned by any queryLenses/searchLensByName/myFavorites ` +
            `call in this conversation. Recommend only lenses you've recalled — look it up first, ` +
            `and pass the ref exactly as it appears.`,
        );
      }
      const lens = byRef.get(pick.ref);
      if (!lens) {
        throw new Error(`Unknown lens ref "${pick.ref}".`);
      }
      return { ...resolveLens(lens, locale, tBrand), reason: pick.reason };
    });
  return { recommendations: resolve(picks) };
}

export function listLenses(
  mount: Mount,
  locale: string,
  refs: string[],
  columns: LensTableColumn[] | undefined,
  intro: string | undefined,
  tBrand: (brand: string) => string,
  recalledRefs: Set<string>,
): { lenses: (ResolvedLens & { owned?: boolean })[]; columns: LensTableColumn[]; intro?: string } {
  const byRef = buildRefIndex(getLensesByMount(mount, locale));
  const seen = new Set<string>();
  const lenses: ResolvedLens[] = [];
  for (const ref of refs) {
    if (seen.has(ref)) {
      continue;
    }
    seen.add(ref);
    if (!recalledRefs.has(ref)) {
      throw new Error(
        `Lens ref "${ref}" was not returned by any queryLenses/searchLensByName/myFavorites call ` +
          `in this conversation. Table only lenses you've recalled — look it up first, and pass ` +
          `the ref exactly as it appears.`,
      );
    }
    const lens = byRef.get(ref);
    if (!lens) {
      throw new Error(`Unknown lens ref "${ref}".`);
    }
    lenses.push(resolveLens(lens, locale, tBrand));
  }
  const lead = intro?.trim();
  return {
    ...(lead ? { intro: lead } : {}),
    lenses,
    columns: columns && columns.length > 0 ? columns : DEFAULT_TABLE_COLUMNS,
  };
}
