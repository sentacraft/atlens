import { queryOptions } from "@tanstack/react-query";
import { lensReviewsViewSchema, type LensReviewsView } from "@/lib/lens/reviews-view";

/** A lens's review findings in the page's language; empty when it has none, and only the collapsed ones for a guest. */
export function lensReviewsQuery(lensId: string, locale: string, signedIn: boolean) {
  return queryOptions({
    queryKey: ["lens-reviews", lensId, locale, signedIn],
    queryFn: async (): Promise<LensReviewsView> => {
      const response = await fetch(`/api/lenses/${encodeURIComponent(lensId)}/reviews?locale=${encodeURIComponent(locale)}`);
      if (!response.ok) {
        throw new Error(`lens_reviews_${response.status}`);
      }
      return lensReviewsViewSchema.parse(await response.json());
    },
    staleTime: 10 * 60 * 1000,
    retry: false,
    // Keep the current lens's data across auth-session transitions so hydration doesn't flash empty and shift layout.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === lensId && previousQuery?.queryKey[2] === locale ? previousData : undefined,
  });
}
