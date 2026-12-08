import { queryOptions } from "@tanstack/react-query";
import { lensReviewsViewSchema, type LensReviewsView } from "@/lib/lens/reviews-view";

/** A lens's review findings in the page's language; empty when it has none, and only the overall verdict with per-group counts for a guest. */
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
    // Keep the guest preview in place while the full findings load after a sign-in. Never the other way: after a
    // sign-out the previous full text must not stay on screen.
    placeholderData: (previousData, previousQuery) =>
      signedIn && previousQuery?.queryKey[1] === lensId && previousQuery.queryKey[2] === locale ? previousData : undefined,
  });
}
