import { describe, expect, it } from "vitest";
import type { Query } from "@tanstack/react-query";
import { lensReviewsQuery } from "../reviews-client";
import type { LensReviewsView } from "../reviews-view";

const FULL: LensReviewsView = { sources: [], claims: [] };
const PREVIEW: LensReviewsView = { sources: [], claims: [], locked: { groups: [] } };

function placeholder(next: boolean, previousKey: unknown[] | null, previousData: LensReviewsView) {
  const options = lensReviewsQuery("lens", "en", next);
  const fn = options.placeholderData as (data: LensReviewsView | undefined, query: Query | undefined) => LensReviewsView | undefined;
  return fn(previousData, previousKey ? ({ queryKey: previousKey } as unknown as Query) : undefined);
}

describe("lensReviewsQuery placeholder", () => {
  it("keeps the guest preview on screen while the full findings load after a sign-in", () => {
    expect(placeholder(true, ["lens-reviews", "lens", "en", false], PREVIEW)).toBe(PREVIEW);
  });

  it("drops the full findings once the account is gone", () => {
    expect(placeholder(false, ["lens-reviews", "lens", "en", true], FULL)).toBeUndefined();
  });

  it("does not carry another lens or language across", () => {
    expect(placeholder(true, ["lens-reviews", "other", "en", false], PREVIEW)).toBeUndefined();
    expect(placeholder(true, ["lens-reviews", "lens", "zh", false], PREVIEW)).toBeUndefined();
  });
});
