import { describe, it, expect } from "vitest";
import {
  filterLenses,
  getAvailableFilterOptions,
  defaultFilters,
  type FilterState,
} from "../lens/lens";
import { getAllLenses } from "../lens/data";

// Completeness net for filterLenses (kept as a readable if-chain rather than a
// registry-driven loop). The filter dimensions are enumerated in several places
// — filterLenses, getAvailableFilterOptions, serialize/parse — and the risk is
// adding a FilterState field but forgetting to wire it into filterLenses, so the
// filter silently does nothing.
//
// `Refinement` is every FilterState field except the sort axis. Typing SAMPLES as
// Record<Refinement, …> makes a new FilterState field a COMPILE error here until
// it gets a sample; the test then runs that sample through filterLenses, so a
// dimension that isn't wired in fails at RUNTIME too.
type Refinement = Exclude<keyof FilterState, "sort" | "sortDir">;

const all = getAllLenses("en");
const baseline = filterLenses(all, defaultFilters);
const opts = getAvailableFilterOptions(baseline);

// One value per dimension that is actually present in the catalog (so filtering
// by it drops the lenses that lack it). Values come from the live data rather
// than hard-coded constants, so they track the dataset.
const SAMPLES: Record<Refinement, Partial<FilterState>> = {
  brands: { brands: [opts.brands[0]] },
  typeFilter: { typeFilter: opts.types[0] },
  focusFilter: { focusFilter: opts.focusModes[0] },
  opticalTrait: { opticalTrait: opts.opticalTraits[0] },
  focusMotorClass: { focusMotorClass: opts.focusMotorClasses[0] },
  features: { features: [opts.features[0]] },
  focalCategory: { focalCategory: opts.focalCategories[0] },
  focalLength: { focalLength: { value: 50, reference: "equivalent" } },
  maxAperture: { maxAperture: 2.8 },
  weightLimit: { weightLimit: 300 },
  filterMm: { filterMm: opts.filterSizes[0] },
};

describe("filterLenses wires up every refinement dimension", () => {
  it.each(Object.keys(SAMPLES) as Refinement[])(
    "%s narrows the default view",
    (key) => {
      const filtered = filterLenses(all, { ...defaultFilters, ...SAMPLES[key] });
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.length).toBeLessThan(baseline.length);
    },
  );

  it("lists photo lenses only, leaving cine lenses to the cine collection", () => {
    expect(baseline.length).toBeGreaterThan(0);
    expect(baseline.some((lens) => lens.isCine)).toBe(false);
    expect(all.some((lens) => lens.isCine)).toBe(true);
  });

  it("merges tilt and shift lenses under the single tilt-shift optical filter", () => {
    expect(opts.opticalTraits).toContain("tilt-shift");
    expect(opts.opticalTraits).not.toContain("tilt");
    expect(opts.opticalTraits).not.toContain("shift");

    const filtered = filterLenses(all, { ...defaultFilters, opticalTrait: "tilt-shift" });
    const expected = baseline.filter(
      (lens) => lens.opticalTraits?.includes("tilt") || lens.opticalTraits?.includes("shift"),
    );
    expect(filtered.map((lens) => lens.id)).toEqual(expected.map((lens) => lens.id));
    expect(filtered.some((lens) => lens.opticalTraits?.includes("tilt"))).toBe(true);
    expect(filtered.some((lens) => lens.opticalTraits?.includes("shift"))).toBe(true);
  });
});
