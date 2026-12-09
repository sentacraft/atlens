import { describe, expect, it } from "vitest";
import { FOCAL_CATEGORIES, focalCategoryPhysicalRange, getFocalCategoriesOf, type FocalCategory } from "@/lib/lens/lens";
import type { Mount } from "@/lib/types";

const keys = FOCAL_CATEGORIES.map((c) => c.key);

describe("focalCategoryPhysicalRange", () => {
  it("gives X mount ranges", () => {
    expect(keys.map((k) => focalCategoryPhysicalRange(k, "X"))).toEqual(["<16mm", "16–23mm", "24–46mm", "47–99mm", "100mm+"]);
  });

  it("gives G mount ranges", () => {
    expect(keys.map((k) => focalCategoryPhysicalRange(k, "G"))).toEqual(["<31mm", "31–44mm", "45–88mm", "89–189mm", "190mm+"]);
  });

  // Each entry is the last mm of category i; the next mm must fall in category i + 1.
  const boundaries: [Mount, number[]][] = [
    ["X", [15, 23, 46, 99]],
    ["G", [30, 44, 88, 189]],
  ];
  for (const [mount, lasts] of boundaries) {
    it(`agrees with getFocalCategoriesOf at every ${mount} boundary`, () => {
      const at = (mm: number): FocalCategory[] => getFocalCategoriesOf({ focalLengthMin: mm, focalLengthMax: mm, mount });
      lasts.forEach((last, i) => {
        expect(at(last)).toEqual([keys[i]]);
        expect(at(last + 1)).toEqual([keys[i + 1]]);
      });
    });
  }
});
