import { getTranslations } from "next-intl/server";
import ReviewSearchLinks from "@/components/lens/ReviewSearchLinks";
import { buildReviewSearchLinks } from "@/lib/lens/review-search";
import type { Lens } from "@/lib/types";

/** Search links to other sites' reviews, samples and discussions of the lens. */
export default async function LensReviewSearch({ lens, locale }: { lens: Lens; locale: string }) {
  const t = await getTranslations("LensReviews");
  const links = buildReviewSearchLinks({
    names: lens.searchAliases.review,
    locale,
    reviewKeyword: t("searchKeyword"),
  });

  return (
    <div>
      {/* The findings render on the client, so the section's `group/reviews` selects by `:has()` which of the two layouts shows. */}
      <div className="hidden flex-col gap-2.5 group-has-[#lens-review-findings]/reviews:flex sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-[13px] font-medium text-zinc-600">{t("title")}</h3>
        <ReviewSearchLinks links={links} layout="pills" />
      </div>
      <div className="flex flex-col gap-4 group-has-[#lens-review-findings]/reviews:hidden">
        <p className="text-[13px] text-zinc-500">{t("subtitle")}</p>
        <ReviewSearchLinks links={links} layout="list" />
      </div>
    </div>
  );
}
