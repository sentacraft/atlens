import { describe, it, expect } from "vitest";
import {
  recallFromLenses,
  recallLenses,
  RECALL_SORTS,
  RECALL_SORT_NAMES,
  type LensConstraints,
  type RecalledLens,
} from "../recall";
import { lensRef } from "../lens-ref";
import { getLensesByMount } from "@/lib/lens/data";
import { SPEC_NA, type Lens } from "@/lib/types";

const refToId = new Map(getLensesByMount("X", "zh").map((l) => [lensRef(l.id), l.id]));

// Component-level eval for the recall layer — the engine behind the queryLenses tool.
// recallLenses is a pure, deterministic function over the static lens catalogue (no LLM),
// so recall, precision, and truncation behaviour can be asserted directly against ground
// truth in CI, without a DeepSeek call or a judge.
//
// Ground truth without hand-labelling: recallLenses' own maxCount is the seam. A call with
// maxCount = ALL returns the complete match set M (evaluate() is the deterministic oracle);
// a call with maxCount = RECALL_LIMIT returns what the model actually receives. recall@N and
// truncation loss are then M vs the capped set — no re-implementation of the filter to drift.

const MOUNT = "X" as const;
const LOCALE = "en";
const RECALL_LIMIT = 20; // mirrors tools.ts — what the model receives per queryLenses call
const ALL = Number.POSITIVE_INFINITY; // uncapped: the full ground-truth match set
const TOL = 0.1; // FOCAL_MATCH_TOLERANCE in recall.ts — coversFocals is matched within this
const tBrand = (brand: string) => brand; // brand translation isn't under test

function recall(constraints: LensConstraints, maxCount: number) {
  return recallLenses(MOUNT, LOCALE, constraints, tBrand, maxCount);
}
// The model-facing projection carries refs, not ids; resolve back for readable assertions.
const idsOf = (lenses: RecalledLens[]) => lenses.map((l) => refToId.get(l.ref) ?? l.ref);
const wideAperture = (a: RecalledLens["maxAperture"]): number | null =>
  a == null ? null : Array.isArray(a) ? a[0] : a;
// Mirrors evaluate()'s coversFocals predicate: the point sits inside the lens's native
// focal range, widened by the tolerance at both ends.
const coversNative = (lens: RecalledLens, point: number) => {
  const [min, max] = lens.focalNativeMm;
  return min * (1 - TOL) <= point && point <= max * (1 + TOL);
};

describe("recallLenses · filter correctness (precision / recall on labelled queries)", () => {
  it("fast portrait primes: prime, covers 56mm native, wide aperture <= f/1.4", () => {
    const c: LensConstraints = { type: "prime", coversFocals: [56], maxApertureF: { wide: 1.4 } };
    const { matches } = recall(c, ALL);
    const ids = idsOf(matches);

    // must-include: the canonical 56mm portrait primes across brands
    expect(ids).toContain("fujifilm-xf-56mmf12-r-x");
    expect(ids).toContain("viltrox-af-56mm-f14-x");
    expect(ids).toContain("sigma-contemporary-56mm-f14-dc-dn-x");

    // must-exclude: a 56mm prime a hair too slow (f/1.7), and a telephoto zoom
    expect(ids).not.toContain("viltrox-af-56mm-f17-air-x");
    expect(ids).not.toContain("fujifilm-xf-70-300mmf4-56-r-lm-ois-wr-x");

    // precision: every returned lens genuinely satisfies the query
    for (const lens of matches) {
      const [min, max] = lens.focalNativeMm;
      expect(min).toBe(max); // prime
      expect(coversNative(lens, 56)).toBe(true);
      expect(wideAperture(lens.maxAperture)).not.toBeNull();
      expect(wideAperture(lens.maxAperture) as number).toBeLessThanOrEqual(1.4);
    }
  });

  it("telephoto zooms reaching 300mm native: includes the long Fuji zooms, excludes primes", () => {
    const c: LensConstraints = { type: "zoom", coversFocals: [300] };
    const { matches } = recall(c, ALL);
    const ids = idsOf(matches);

    expect(ids).toContain("fujifilm-xf-70-300mmf4-56-r-lm-ois-wr-x");
    expect(ids).toContain("fujifilm-xf-100-400mmf45-56-r-lm-ois-wr-x");
    expect(ids).toContain("fujifilm-xf-150-600mmf56-8-r-lm-ois-wr-x");
    expect(ids).not.toContain("fujifilm-xf-56mmf12-r-x"); // a prime

    for (const lens of matches) {
      const [min, max] = lens.focalNativeMm;
      expect(min).not.toBe(max); // zoom
      expect(coversNative(lens, 300)).toBe(true);
    }
  });

  it("compact & light primes under 200g: every returned lens obeys the weight bound", () => {
    const c: LensConstraints = { type: "prime", maxWeightG: 200 };
    const { matches } = recall(c, ALL);

    expect(matches.length).toBeGreaterThan(0);
    expect(idsOf(matches)).toContain("viltrox-af-56mm-f17-air-x"); // a known 171g prime
    for (const lens of matches) {
      // maxWeightG demotes missing-weight lenses to `maybe`, so every match has a weight.
      expect(lens.weightG).not.toBeNull();
      expect(lens.weightG as number).toBeLessThanOrEqual(200);
    }
  });

  it("normalizes brand names with spaces, hyphens, casing, or diacritics to catalog slugs", () => {
    const brightin = recall({ brands: ["Brightin Star"] }, ALL);
    const sg = recall({ brands: ["SG-Image"] }, ALL);
    const voigt = recall({ brands: ["Voigtländer"] }, ALL);

    expect(brightin.totalMatched).toBeGreaterThan(0);
    expect(sg.totalMatched).toBeGreaterThan(0);
    expect(voigt.totalMatched).toBeGreaterThan(0);
    expect(idsOf(brightin.matches)).toEqual(idsOf(recall({ brands: ["brightinstar"] }, ALL).matches));
    expect(idsOf(sg.matches)).toEqual(idsOf(recall({ brands: ["sgimage"] }, ALL).matches));
    expect(idsOf(voigt.matches)).toEqual(idsOf(recall({ brands: ["voigtlander"] }, ALL).matches));
  });
});

// Every sort name promises which end leads, and the RECALL_LIMIT cap makes that promise
// load-bearing: whatever the sort puts last is what the model never sees. These assert the
// promise against the catalogue, so a name can't come to mean its opposite the way
// zoomRatio-ascending once did while its gloss read "most versatile".
describe("recallLenses · each sort name leads with the end it names", () => {
  const lead = (constraints: LensConstraints, read: (l: RecalledLens) => number | null) =>
    read(recall(constraints, RECALL_LIMIT).matches[0]);

  it.each([
    ["longestReach", "widest", (l: RecalledLens) => l.focalNativeMm[1]],
    ["widestZoomRange", "widest", (l: RecalledLens) => l.focalNativeMm[1] / l.focalNativeMm[0]],
    ["heaviest", "lightest", (l: RecalledLens) => l.weightG],
    ["priciest", "cheapest", (l: RecalledLens) => l.price?.amount ?? null],
    ["newest", "oldest", (l: RecalledLens) => l.releaseYear ?? null],
  ] as const)("%s leads with a larger value than %s", (high, low, read) => {
    const hi = lead({ type: "zoom", sortBy: high }, read);
    const lo = lead({ type: "zoom", sortBy: low }, read);
    expect(hi).not.toBeNull();
    expect(lo).not.toBeNull();
    expect(hi as number).toBeGreaterThan(lo as number);
  });

  // The two axes whose named end is the SMALLER value, so a sign error here reads as a
  // pass on the table above.
  it.each([
    ["fastest", (l: RecalledLens) => wideAperture(l.maxAperture)],
    ["mostCompact", (l: RecalledLens) => l.length?.mm ?? null],
  ] as const)("%s leads with the smallest value on its axis", (sortBy, read) => {
    const leadValue = lead({ type: "prime", sortBy }, read);
    const rest = recall({ type: "prime", sortBy }, RECALL_LIMIT)
      .matches.map(read)
      .filter((v): v is number => v !== null);
    expect(leadValue).not.toBeNull();
    expect(leadValue as number).toBe(Math.min(...rest));
  });

  it("mostMagnification leads with the highest magnification", () => {
    const { matches } = recall({ sortBy: "mostMagnification" }, RECALL_LIMIT);
    const values = matches.map((l) => l.magnification).filter((v): v is number => v !== null);
    expect(matches[0].magnification).toBe(Math.max(...values));
  });

  it("every name in the schema is covered by a runtime mapping", () => {
    for (const name of RECALL_SORT_NAMES) {
      expect(RECALL_SORTS[name], `${name} has no field/direction`).toBeDefined();
    }
  });
});

describe("recallLenses · truncation under the no-sortBy default", () => {
  // "Show me zooms" over-matches (35 zooms > RECALL_LIMIT). With no sortBy the default is
  // wideEnd-ascending, so in isolation the cap keeps the 20 widest zooms and drops the most
  // telephoto ones. These tests pin that mechanical behaviour; the note on the last one covers
  // why it isn't a live user-facing bug.
  const zooms: LensConstraints = { type: "zoom" };

  it("caps at RECALL_LIMIT while reporting the honest full match count", () => {
    const full = recall(zooms, ALL);
    const capped = recall(zooms, RECALL_LIMIT);

    expect(full.totalMatched).toBeGreaterThan(RECALL_LIMIT); // truncation is actually active
    expect(capped.matches.length).toBe(RECALL_LIMIT);
    expect(capped.totalMatched).toBe(full.totalMatched); // count stays honest under the cap
    // the capped set is exactly the top slice of the full set — nothing conjured, only dropped
    expect(idsOf(capped.matches)).toEqual(idsOf(full.matches).slice(0, RECALL_LIMIT));
  });

  it("recall@20 < 1: the cap drops real matches", () => {
    const full = recall(zooms, ALL);
    const capped = recall(zooms, RECALL_LIMIT);
    expect(capped.matches.length / full.totalMatched).toBeLessThan(1);
  });

  it("no-sortBy default drops the tele extreme — pinned, but not a live bug", () => {
    // Called with no sortBy, the wideEnd-asc default ranks this true match (a zoom at the tele
    // extreme: 150mm native = 225mm-equiv, the largest wideEnd among zooms) last, so the cap
    // removes it. That is a directional bias of the recall function in isolation — but NOT a live
    // failure: over real turns the model always supplies its own sortBy (a reach need -> reach desc,
    // which surfaces exactly this lens), so this default path isn't exercised. The guard against a
    // future model that stops sorting is a behavioural eval (backlog), not an intent-aware cap here
    // — so this stays a characterization, not a test awaiting a recall-layer fix.
    const tele = "fujifilm-xf-150-600mmf56-8-r-lm-ois-wr-x";
    expect(idsOf(recall(zooms, ALL).matches)).toContain(tele); // it IS a match
    expect(idsOf(recall(zooms, RECALL_LIMIT).matches)).not.toContain(tele); // the no-sortBy cap drops it
  });
});

describe("recallLenses · one-sided focal-reach bounds (minReach / maxWide)", () => {
  it("minReach keeps a longer PRIME that coversFocals drops", () => {
    const reach: LensConstraints = { minReach: 400 };
    const ids = idsOf(recall(reach, ALL).matches);

    // the 500mm prime and the long zooms all reach past 400
    expect(ids).toContain("fujifilm-xf-500mmf56-r-lm-ois-wr-x");
    expect(ids).toContain("fujifilm-xf-150-600mmf56-8-r-lm-ois-wr-x");
    expect(ids).toContain("fujifilm-xf-100-400mmf45-56-r-lm-ois-wr-x");

    // the gap this fixes: coversFocals:[400] drops the 500 prime — it doesn't pass THROUGH 400
    expect(idsOf(recall({ coversFocals: [400] }, ALL).matches)).not.toContain(
      "fujifilm-xf-500mmf56-r-lm-ois-wr-x",
    );

    // precision: every match's long end reaches at least 400 (within tolerance)
    for (const lens of recall(reach, ALL).matches) {
      expect(lens.focalNativeMm[1]).toBeGreaterThanOrEqual(400 * (1 - TOL));
    }
  });

  it("maxWide keeps a wider PRIME that coversFocals drops", () => {
    const wide: LensConstraints = { maxWide: 12 };
    const ids = idsOf(recall(wide, ALL).matches);

    // rectilinear primes WIDER than 12mm (8mm, 9mm) plus a wide zoom
    expect(ids).toContain("fujifilm-xf-8mmf35-r-wr-x");
    expect(ids).toContain("viltrox-af-9mm-f28-air-x");
    expect(ids).toContain("fujifilm-xf-8-16mmf28-r-lm-wr-x");

    // the gap this fixes: coversFocals:[12] drops the 8mm prime — it doesn't pass THROUGH 12
    expect(idsOf(recall({ coversFocals: [12] }, ALL).matches)).not.toContain(
      "fujifilm-xf-8mmf35-r-wr-x",
    );

    // precision: every match's wide end is at least as wide as 12 (within tolerance)
    for (const lens of recall(wide, ALL).matches) {
      expect(lens.focalNativeMm[0]).toBeLessThanOrEqual(12 * (1 + TOL));
    }
  });

  it("minReach + maxWide compose into an intersection window [A,B]", () => {
    // range [lo,hi] overlaps [150,300] iff hi >= 150 (minReach) and lo <= 300 (maxWide).
    const ids = idsOf(recall({ minReach: 150, maxWide: 300 }, ALL).matches);

    expect(ids).toContain("fujifilm-xf-70-300mmf4-56-r-lm-ois-wr-x"); // [70,300] overlaps
    expect(ids).toContain("fujifilm-xf-100-400mmf45-56-r-lm-ois-wr-x"); // [100,400] overlaps
    expect(ids).not.toContain("fujifilm-xf-500mmf56-r-lm-ois-wr-x"); // [500,500] is past 300
    expect(ids).not.toContain("fujifilm-xf-18-55mmf28-4-r-lm-ois-x"); // [18,55] never reaches 150
  });
});

describe("recallLenses · null leaves an axis unrestricted", () => {
  it("recalls the same lenses when every unused field is null as when it is left out", () => {
    const set: LensConstraints = { type: "prime", focalWithin: { max: 18 }, maxApertureF: { wide: 2 } };
    const nulled: LensConstraints = {
      ...set,
      brands: null,
      focus: null,
      usage: null,
      features: null,
      opticalTraits: null,
      coversFocals: null,
      focalWithin: { min: null, max: 18 },
      minReach: null,
      maxWide: null,
      maxWeightG: null,
      maxLengthMm: null,
      maxApertureF: { wide: 2, tele: null },
      maxPrice: null,
      minMagnification: null,
      maxMinFocusDistanceCm: null,
      minApertureBladeCount: null,
      minReleaseYear: null,
      filterMm: null,
      focusMotorClasses: null,
      sortBy: null,
    };

    const expected = recall(set, ALL);
    expect(expected.matches.length).toBeGreaterThan(0);
    expect(recall(nulled, ALL)).toEqual(expected);
  });
});

function makeLens(overrides: Partial<Lens> = {}): Lens {
  return {
    id: "test-lens-x",
    brand: "alpha",
    mount: "X",
    model: "35mm F1.4",
    officialLinks: {},
    focalLengthMin: 35,
    focalLengthMax: 35,
    maxAperture: 1.4,
    minAperture: 16,
    af: true,
    ois: false,
    wr: false,
    apertureRing: false,
    powerZoom: false,
    internalZoom: false,
    weightG: 200,
    diameterMm: 60,
    length: { mm: 50 },
    angleOfViewCalc: 44,
    searchAliases: { store: { en: "Alpha 35mm F1.4" }, review: { en: "Alpha 35mm F1.4" } },
    ...overrides,
  };
}

function recallFixture(lenses: readonly Lens[], constraints: LensConstraints, maxCount = ALL) {
  return recallFromLenses(lenses, LOCALE, constraints, tBrand, maxCount);
}

function fixtureIds(lenses: readonly Lens[], recalled: RecalledLens[]) {
  const byRef = new Map(lenses.map((lens) => [lensRef(lens.id), lens.id]));
  return recalled.map((lens) => byRef.get(lens.ref) ?? lens.ref);
}

describe("recallLenses · maybeBrands", () => {
  it("names every brand behind the lenses missing the filtered year, past the cap", () => {
    const lenses = [
      makeLens({ id: "dated-1", brand: "fujifilm", releaseYear: 2024 }),
      makeLens({ id: "undated-1", brand: "brand-a" }),
      makeLens({ id: "undated-2", brand: "brand-b" }),
      makeLens({ id: "undated-3", brand: "brand-c" }),
      makeLens({ id: "undated-4", brand: "brand-d" }),
    ];
    const result = recallFixture(lenses, { minReleaseYear: 2023 }, 3);

    expect(result.maybe).toHaveLength(3);
    expect(new Set(result.maybeBrands)).toEqual(new Set(["brand-a", "brand-b", "brand-c", "brand-d"]));
    expect(result.maybeBrands.length).toBe(4);
  });

  it("is empty when no lens is uncertain", () => {
    const lenses = [makeLens({ id: "prime-1", releaseYear: 2024 })];
    expect(recallFixture(lenses, { type: "prime" }).maybeBrands).toEqual([]);
  });
});

describe("recallLenses · a sort with no value puts the lens in maybe", () => {
  const fixture = [
    makeLens({ id: "undated-1", brand: "undated-co", focalLengthMin: 23, focalLengthMax: 23 }),
    makeLens({ id: "undated-2", brand: "undated-co", focalLengthMin: 56, focalLengthMax: 56 }),
    makeLens({
      id: "dated-old",
      brand: "dated-co",
      releaseYear: 2016,
      weightG: 180,
      pricing: { global: { new: [{ price: 499, currency: "USD", source: "Shop", url: "https://example.com", sampledAt: "2026-01-01" }] } },
    }),
    makeLens({
      id: "dated-new",
      brand: "dated-co",
      releaseYear: 2025,
      weightG: 260,
      pricing: { global: { new: [{ price: 899, currency: "USD", source: "Shop", url: "https://example.com", sampledAt: "2026-01-01" }] } },
    }),
  ];

  it("a brand with no release years has no matches under newest, and every lens is a maybe for releaseYear", () => {
    const result = recallFixture(fixture, { brands: ["undated-co"], sortBy: "newest" });

    expect(result.matches).toEqual([]);
    expect(result.totalMatched).toBe(0);
    expect(result.totalMaybe).toBe(2);
    expect(result.maybe.every((m) => m.missingFields.includes("releaseYear"))).toBe(true);
    expect(result.maybeBrands).toEqual(["undated-co"]);
  });

  it("a brand with years ranks by them: newest first, none left out", () => {
    const result = recallFixture(fixture, { brands: ["dated-co"], sortBy: "newest" });

    expect(result.maybe).toEqual([]);
    expect(result.matches.map((lens) => lens.releaseYear)).toEqual([2025, 2016]);
  });

  it("keeps the lenses a filter could not judge, deduplicating when the sort field is the same missing field", () => {
    const result = recallFixture(fixture, { minReleaseYear: 2023, sortBy: "newest" });

    expect(fixtureIds(fixture, result.matches)).toEqual(["dated-new"]);
    expect(result.maybe).toHaveLength(2);
    expect(result.maybe.every((m) => m.lens.releaseYear == null)).toBe(true);
    expect(result.maybe.every((m) => m.missingFields.filter((f) => f === "releaseYear").length === 1)).toBe(true);
  });

  it("cheapest leaves lenses with no price out of the matches", () => {
    const result = recallFixture(fixture, { type: "prime", sortBy: "cheapest" });

    expect(fixtureIds(fixture, result.matches)).toEqual(["dated-old", "dated-new"]);
    expect(result.maybe).toHaveLength(2);
    expect(result.maybe.every((m) => m.lens.price == null && m.missingFields.includes("price"))).toBe(true);
  });

  it("sorts every lens has a value for leave nothing in maybe", () => {
    expect(recallFixture(fixture, { type: "prime", sortBy: "lightest" }).maybe).toEqual([]);
    expect(recallFixture(fixture, { type: "prime", sortBy: "widest" }).maybe).toEqual([]);
  });
});

describe("recallLenses · truncation summary", () => {
  it("attaches full-match summary only when matches exceed maxCount", () => {
    const truncated = recall({ type: "prime" }, 5);
    expect(truncated.matches).toHaveLength(5);
    expect(truncated.totalMatched).toBeGreaterThan(5);
    expect(truncated.summary).toBeDefined();
    expect(truncated.summary?.primes).toBe(truncated.totalMatched);
    expect(truncated.summary?.zooms).toBe(0);
    expect(Object.values(truncated.summary?.brands ?? {}).reduce((a, b) => a + b, 0)).toBe(truncated.totalMatched);
    expect(truncated.summary?.focalMinMm).not.toBeNull();
    expect(truncated.summary?.focalMaxMm).not.toBeNull();

    const exact = recall({ type: "prime" }, truncated.totalMatched);
    expect(exact.matches).toHaveLength(truncated.totalMatched);
    expect(exact.summary).toBeUndefined();
  });
});

describe("recallLenses · filterMm, focusMotorClasses, and minFocusDistance", () => {
  it("filterMm matches exact front thread size, excludes non-matching and N/A lenses, and routes missing values to maybe", () => {
    const lenses = [
      makeLens({ id: "match-62", filterMm: 62 }),
      makeLens({ id: "na-filter", filterMm: SPEC_NA }),
      makeLens({ id: "other-58", filterMm: 58 }),
      makeLens({ id: "missing-filter", filterMm: undefined }),
    ];
    const result = recallFixture(lenses, { filterMm: 62 });

    expect(fixtureIds(lenses, result.matches)).toEqual(["match-62"]);
    expect(fixtureIds(lenses, result.maybe.map((m) => m.lens))).toEqual(["missing-filter"]);
    expect(result.maybe[0].missingFields).toEqual(["filterMm"]);
  });

  it("focusMotorClasses restricts matches to requested AF motor classes, excludes MF, and puts unknown-motor AF lenses in maybe", () => {
    const lenses = [
      makeLens({ id: "af-linear", af: true, focusMotor: "Linear Motor" }),
      makeLens({ id: "af-stm", af: true, focusMotor: "STM" }),
      makeLens({ id: "af-unknown", af: true, focusMotor: undefined }),
      makeLens({ id: "mf-lens", af: false, focusMotor: undefined }),
    ];
    const result = recallFixture(lenses, { focusMotorClasses: ["linear"] });

    expect(fixtureIds(lenses, result.matches)).toEqual(["af-linear"]);
    expect(fixtureIds(lenses, result.maybe.map((m) => m.lens))).toEqual(["af-unknown"]);
    expect(result.maybe[0].missingFields).toEqual(["focusMotor"]);
  });

  it("maxMinFocusDistanceCm filters by shortest MFD including macro mode and routes missing MFD to maybe", () => {
    const lenses = [
      makeLens({ id: "close-normal", minFocusDistance: { normal: { cm: 12 } } }),
      makeLens({ id: "close-macro", minFocusDistance: { normal: { cm: 30 }, macro: { cm: 14 } } }),
      makeLens({ id: "far-lens", minFocusDistance: { normal: { cm: 50 } } }),
      makeLens({ id: "missing-mfd", minFocusDistance: undefined }),
    ];
    const result = recallFixture(lenses, { maxMinFocusDistanceCm: 15 });

    expect(fixtureIds(lenses, result.matches).sort()).toEqual(["close-macro", "close-normal"]);
    expect(fixtureIds(lenses, result.maybe.map((m) => m.lens))).toEqual(["missing-mfd"]);
    expect(result.maybe[0].missingFields).toEqual(["minFocusDistance"]);
  });

  it("closestFocus ranks shortest minimum focus distance first and moves missing MFD to maybe", () => {
    const lenses = [
      makeLens({ id: "mfd-50", minFocusDistance: { normal: { cm: 50 } } }),
      makeLens({ id: "mfd-macro-14", minFocusDistance: { normal: { cm: 30 }, macro: { cm: 14 } } }),
      makeLens({ id: "mfd-25", minFocusDistance: { normal: { cm: 25 } } }),
      makeLens({ id: "mfd-missing", minFocusDistance: undefined }),
    ];
    const result = recallFixture(lenses, { type: "prime", sortBy: "closestFocus" });

    expect(fixtureIds(lenses, result.matches)).toEqual(["mfd-macro-14", "mfd-25", "mfd-50"]);
    expect(fixtureIds(lenses, result.maybe.map((m) => m.lens))).toEqual(["mfd-missing"]);
    expect(result.maybe[0].missingFields).toEqual(["minFocusDistance"]);
  });
});
