import type { Lens, Mount, OpticalTrait, SearchName } from "@/lib/types";
import { deriveSpecialty } from "@/lib/lens/specialty";

export const MAX_COMPARE = 4;

export type CompareChipState = "selected" | "full" | "idle";

/** The add-to-compare control's state; `full` means the list has no room for this lens. */
export function compareChipState(selected: boolean, full: boolean): CompareChipState {
  return selected ? "selected" : full ? "full" : "idle";
}

/** `LensList` message keys for the add-to-compare control's accessible name, by state. */
export const COMPARE_CHIP_LABEL_KEY = {
  selected: "removeFromCompare",
  full: "compareFull",
  idle: "addToCompare",
} as const satisfies Record<CompareChipState, string>;

export const CROP_FACTOR: Record<Mount, number> = {
  X: 1.5,
  G: 0.79, // GFX 44×33 mm diagonal ≈54.78 mm vs FF ≈43.3 mm
};

export const LENS_TYPES = ["prime", "zoom"] as const;
export type LensType = (typeof LENS_TYPES)[number];

/** A search name in the page language when there is one, else in English. */
export function searchNameFor(name: SearchName, locale: string): string {
  return (locale === "zh" && name.zh) || name.en;
}

export function isZoom(lens: Lens): boolean {
  return lens.focalLengthMin !== lens.focalLengthMax;
}

export const FILTER_FEATURE_KEYS = [
  "ois",
  "wr",
  "apertureRing",
  "powerZoom",
  "internalZoom",
] as const satisfies readonly (keyof Lens)[];

export const FOCUS_FILTERS = ["auto", "manual"] as const;
export type FocusFilter = (typeof FOCUS_FILTERS)[number];

export type FilterFeatureKey = (typeof FILTER_FEATURE_KEYS)[number];

// wr: "partial" counts. powerZoom / internalZoom: only `true` counts, so primes ("N/A") never match.
export function lensHasFeature(lens: Lens, key: FilterFeatureKey): boolean {
  if (key === "wr") {
    return lens.wr === true || lens.wr === "partial";
  }
  return lens[key] === true;
}

// Boundaries are FF-equivalent mm.
export const FOCAL_CATEGORIES = [
  {
    key: "ultrawide",
    /** FF equiv max: <24mm */
    equivMaxExclusive: 24,
  },
  {
    key: "wide",
    equivMinInclusive: 24,
    equivMaxExclusive: 35,
  },
  {
    key: "standard",
    equivMinInclusive: 35,
    equivMaxExclusive: 70,
  },
  {
    key: "mediumTele",
    equivMinInclusive: 70,
    equivMaxExclusive: 150,
  },
  {
    key: "superTele",
    /** FF equiv min: >=150mm */
    equivMinInclusive: 150,
  },
] as const;

export type FocalCategory = (typeof FOCAL_CATEGORIES)[number]["key"];

export function getFocalCategoriesOf(lens: {
  focalLengthMin: number;
  focalLengthMax: number;
  mount: Mount;
}): FocalCategory[] {
  const cropFactor = CROP_FACTOR[lens.mount];
  const lensEquivMin = lens.focalLengthMin * cropFactor;
  const lensEquivMax = lens.focalLengthMax * cropFactor;

  return FOCAL_CATEGORIES.filter((cat) => {
    const catMin = "equivMinInclusive" in cat ? cat.equivMinInclusive : -Infinity;
    const catMax = "equivMaxExclusive" in cat ? cat.equivMaxExclusive : Infinity;
    return lensEquivMin < catMax && lensEquivMax >= catMin;
  }).map((cat) => cat.key);
}

/** Physical focal range of a category on a mount, in whole mm, agreeing with `getFocalCategoriesOf` at integer lengths. */
export function focalCategoryPhysicalRange(category: FocalCategory, mount: Mount): string {
  const cat = FOCAL_CATEGORIES.find((c) => c.key === category)!;
  const crop = CROP_FACTOR[mount];
  // The epsilon keeps an exact quotient (24 / 1.5) from rounding up to the next integer.
  const minMm = "equivMinInclusive" in cat ? Math.ceil(cat.equivMinInclusive / crop - 1e-9) : undefined;
  const maxExclusiveMm = "equivMaxExclusive" in cat ? Math.ceil(cat.equivMaxExclusive / crop - 1e-9) : undefined;
  if (minMm === undefined) {
    return `<${maxExclusiveMm}mm`;
  }
  if (maxExclusiveMm === undefined) {
    return `${minMm}mm+`;
  }
  return `${minMm}–${maxExclusiveMm - 1}mm`;
}

export const FOCUS_MOTOR_CLASSES = ["linear", "stepping", "dc", "other"] as const;
export type FocusMotorClass = (typeof FOCUS_MOTOR_CLASSES)[number];

// Undefined for MF lenses and for AF lenses with no documented motor. No ultrasonic class:
// no lens in the data has one yet.
export function classifyFocusMotor(lens: Lens): FocusMotorClass | undefined {
  if (!lens.af) {
    return undefined;
  }
  const m = lens.focusMotor;
  if (!m) {
    return undefined;
  }

  const s = m.toLowerCase();
  // LM, HLA, VXD, VCM, Linear Motor variants, HyperVCM
  if (/\b(lm|hla|vxd|vcm)\b/.test(s) || s.includes("linear") || s.includes("hypervcm")) {
    return "linear";
  }
  // STM, RXD, Stepping/Stepper Motor
  if (/\b(stm|rxd)\b/.test(s) || s.includes("stepping") || s.includes("stepper")) {
    return "stepping";
  }
  // Includes Fujifilm's legacy "High-Precision Motor" label.
  if (/\bdc\b/.test(s) || s.includes("high-precision motor") || s.includes("high precision motor")) {
    return "dc";
  }
  return "other";
}

export type FocalReference = "equivalent" | "actual";

export interface CustomFocalFilter {
  value: number | null;
  reference: FocalReference;
}

export const APERTURE_FILTER_STOPS = [1.4, 2, 2.8, 3.5, 4, 5.6] as const;
export const WEIGHT_LIMIT_PRESETS = [150, 300, 500, 1000] as const;

export function convertFocalLength(value: number, from: FocalReference, to: FocalReference, mount: Mount): number {
  if (from === to) {
    return value;
  }
  return to === "equivalent" ? value * CROP_FACTOR[mount] : value / CROP_FACTOR[mount];
}

export const OPTICAL_TRAIT_FILTERS = [
  "macro",
  "anamorphic",
  "tilt-shift",
  "fisheye",
  "probe",
] as const;
export type OpticalTraitFilter = (typeof OPTICAL_TRAIT_FILTERS)[number];

export interface FilterState {
  brands: string[]; // empty = all brands
  typeFilter: LensType | null; // null = all types
  focusFilter: FocusFilter | null; // null = all
  opticalTrait: OpticalTraitFilter | null; // null = no filter
  focusMotorClass: FocusMotorClass | null; // null = no filter
  features: FilterFeatureKey[]; // empty = no requirement
  focalCategory: FocalCategory | null; // null = all categories
  focalLength: CustomFocalFilter | null;
  maxAperture: number | null;
  weightLimit: number | null;
  filterMm: number | null; // front filter thread diameter; null = any
  sort: SortKey;
  sortDir: "asc" | "desc";
}

export const defaultFilters: FilterState = {
  brands: [],
  typeFilter: null,
  focusFilter: null,
  opticalTrait: null,
  focusMotorClass: null,
  features: [],
  focalCategory: null,
  focalLength: null,
  maxAperture: null,
  weightLimit: null,
  filterMm: null,
  sort: "focalLength",
  sortDir: "asc",
};

/** The fields that differ from defaultFilters. */
export function changedFilters(filters: FilterState): Partial<FilterState> {
  return Object.fromEntries(
    Object.entries(filters).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(defaultFilters[key as keyof FilterState]),
    ),
  );
}

/** Filters the lens library, which lists photo lenses only: cine lenses live in the cine collection. */
export function filterLenses(lenses: Lens[], filters: FilterState): Lens[] {
  return lenses.filter((lens) => {
    if (filters.brands.length > 0 && !filters.brands.includes(lens.brand)) {
      return false;
    }

    if (filters.typeFilter && filters.typeFilter !== (isZoom(lens) ? "zoom" : "prime")) {
      return false;
    }

    if (filters.focusFilter === "auto" && !lens.af) {
      return false;

    }
    if (filters.focusFilter === "manual" && lens.af) {
      return false;
    }

    const { isCine, opticalTraits } = deriveSpecialty(lens);
    if (isCine) {
      return false;
    }
    if (filters.opticalTrait !== null && !matchesOpticalTraitFilter(opticalTraits, filters.opticalTrait)) {
      return false;
    }

    if (filters.focusMotorClass && classifyFocusMotor(lens) !== filters.focusMotorClass) {
      return false;

    }

    for (const field of FILTER_FEATURE_KEYS) {
      if (filters.features.includes(field) && !lensHasFeature(lens, field)) {
        return false;
      }
    }
    if (filters.focalLength !== null) {
      const { value, reference } = filters.focalLength;
      if (value !== null && Number.isFinite(value) && value > 0) {
        const min = convertFocalLength(lens.focalLengthMin, "actual", reference, lens.mount);
        const max = convertFocalLength(lens.focalLengthMax, "actual", reference, lens.mount);
        const lower = value / 1.05;
        const upper = value * 1.05;
        const tolerance = value * Number.EPSILON * 8;
        if (min - upper > tolerance || lower - max > tolerance) {
          return false;
        }
      }
    } else if (filters.focalCategory !== null) {
      if (!getFocalCategoriesOf(lens).includes(filters.focalCategory)) {
        return false;
      }
    }
    if (filters.maxAperture !== null && Number.isFinite(filters.maxAperture) && filters.maxAperture > 0) {
      const aperture = leadingValue(lens.maxAperture);
      if (aperture === undefined || !Number.isFinite(aperture) || aperture > filters.maxAperture) {
        return false;
      }
    }
    if (filters.weightLimit !== null && Number.isFinite(filters.weightLimit) && filters.weightLimit > 0) {
      const weight = Array.isArray(lens.weightG) ? lens.weightG[1] : lens.weightG;
      if (weight === undefined || !Number.isFinite(weight) || weight > filters.weightLimit) {
        return false;
      }
    }
    if (filters.filterMm !== null && !(typeof lens.filterMm === "number" && lens.filterMm === filters.filterMm)) {
      return false;
    }
    return true;
  });
}

// Fujifilm first, then major Japanese brands, then Chinese brands by pinyin initial.
export const BRAND_DISPLAY_ORDER: string[] = [
  "fujifilm",
  "tamron",
  "sigma",
  "ttartisan",
  "7artisans",
  "sgimage",
  "viltrox",
  "brightinstar",
];

export function getUniqueBrands(lenses: Lens[]): string[] {
  return [...new Set(lenses.map((l) => l.brand))].sort();
}

function matchesOpticalTraitFilter(
  opticalTraits: readonly OpticalTrait[],
  filter: OpticalTraitFilter,
): boolean {
  if (filter === "tilt-shift") {
    return opticalTraits.includes("tilt") || opticalTraits.includes("shift");
  }
  return opticalTraits.includes(filter);
}

export function getAvailableOpticalTraits(
  lenses: { isCine?: boolean; opticalTraits?: OpticalTrait[] }[],
): OpticalTraitFilter[] {
  const present = new Set<OpticalTraitFilter>();
  for (const lens of lenses) {
    for (const trait of deriveSpecialty(lens).opticalTraits) {
      present.add(trait === "tilt" || trait === "shift" ? "tilt-shift" : trait);
    }
  }
  return OPTICAL_TRAIT_FILTERS.filter((filter) => present.has(filter));
}

export function selectPhotoLenses(lenses: Lens[]): Lens[] {
  return lenses.filter((lens) => !deriveSpecialty(lens).isCine);
}

export function getOrderedUniqueBrands(lenses: Lens[]): string[] {
  const present = new Set(lenses.map((l) => l.brand));
  const ordered = BRAND_DISPLAY_ORDER.filter((b) => present.has(b));
  const rest = [...present].filter((b) => !BRAND_DISPLAY_ORDER.includes(b)).sort();
  return [...ordered, ...rest];
}

export interface AvailableFilterOptions {
  brands: string[];
  opticalTraits: OpticalTraitFilter[];
  features: FilterFeatureKey[];
  focusMotorClasses: FocusMotorClass[];
  focalCategories: FocalCategory[];
  types: LensType[];
  focusModes: FocusFilter[];
  filterSizes: number[];
}

// A control whose every value yields zero results in the current scope is hidden.
export function getAvailableFilterOptions(lenses: Lens[]): AvailableFilterOptions {
  const features = new Set<FilterFeatureKey>();
  const motors = new Set<FocusMotorClass>();
  const focals = new Set<FocalCategory>();
  const types = new Set<LensType>();
  const focusModes = new Set<FocusFilter>();
  const filterSizes = new Set<number>();

  for (const lens of lenses) {
    for (const field of FILTER_FEATURE_KEYS) {
      if (lensHasFeature(lens, field)) {
        features.add(field);
      }
    }
    const motor = classifyFocusMotor(lens);
    if (motor) {
      motors.add(motor);
    }
    for (const cat of getFocalCategoriesOf(lens)) {
      focals.add(cat);
    }
    types.add(isZoom(lens) ? "zoom" : "prime");
    focusModes.add(lens.af ? "auto" : "manual");
    if (typeof lens.filterMm === "number" && Number.isFinite(lens.filterMm) && lens.filterMm > 0) {
      filterSizes.add(lens.filterMm);
    }
  }

  return {
    brands: getOrderedUniqueBrands(lenses),
    opticalTraits: getAvailableOpticalTraits(lenses),
    features: FILTER_FEATURE_KEYS.filter((f) => features.has(f)),
    focusMotorClasses: FOCUS_MOTOR_CLASSES.filter((m) => motors.has(m)),
    focalCategories: FOCAL_CATEGORIES.map((c) => c.key).filter((k) => focals.has(k)),
    types: LENS_TYPES.filter((t) => types.has(t)),
    focusModes: FOCUS_FILTERS.filter((m) => focusModes.has(m)),
    filterSizes: [...filterSizes].sort((a, b) => a - b),
  };
}

// No fallback to the other locale's link.
export function getLensUrl(lens: Lens, locale?: string): string | undefined {
  const { cn, global } = lens.officialLinks ?? {};
  return locale === "zh" ? cn ?? global : global ?? cn;
}

export const SORT_KEYS = ["focalLength", "maxAperture", "weightG", "length"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export function sortLenses(
  lenses: Lens[],
  key: SortKey,
  dir: "asc" | "desc"
): Lens[] {
  const toComparable: Record<SortKey, (lens: Lens) => number> = {
    focalLength: (lens) => (dir === "asc" ? lens.focalLengthMin : lens.focalLengthMax),
    // Cine lenses publish only T-stops.
    maxAperture: (lens) => leadingValue(lens.maxAperture ?? lens.maxTStop) ?? Number.POSITIVE_INFINITY,
    weightG: (lens) => leadingValue(lens.weightG) ?? Number.POSITIVE_INFINITY,
    length: (lens) => lens.length?.mm ?? Number.POSITIVE_INFINITY,
  };

  return [...lenses].sort((a, b) => {
    const delta = toComparable[key](a) - toComparable[key](b);
    return dir === "asc" ? delta : -delta;
  });
}

export function leadingValue(value: number | [number, number] | undefined): number | undefined {
  return Array.isArray(value) ? value[0] : value;
}

