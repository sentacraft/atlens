"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Weight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { track } from "@/lib/analytics/analytics";
import { getLensImageUrl, lensImageStyle } from "@/lib/lens/image";
import { weightDisplay } from "@/lib/lens/format";
import { formatPrice } from "@/lib/lens/pricing";
import Markdown from "@/components/askiris/Markdown";
import LensActions from "@/components/lens/LensActions";
import OwnedMark from "@/components/lens/OwnedMark";
import type { Recommendation } from "@/lib/ai/recall";
import { lensPath } from "@/lib/url/routes";

export default function RecommendationDeck({
  recommendations,
}: {
  recommendations: Recommendation[];
}) {
  return (
    // Columns follow the chat's own width, not the screen's: the side panel is narrow on any screen.
    <div className="@container">
      <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @xl:gap-3">
        {recommendations.map((rec) => (
          <RecommendationCard key={rec.id} rec={rec} />
        ))}
      </div>
    </div>
  );
}

const REASON_CLS =
  "text-muted-foreground text-xs leading-normal [&_p]:m-0 [&_strong]:text-foreground [&_strong]:font-medium";

// EVAL MIRROR: `formatCard` in eval/promptfoo/provider.mjs hand-writes what the judges read
// for a card.
function RecommendationCard({ rec }: { rec: Recommendation }) {
  const tPricing = useTranslations("Pricing");
  const weight = rec.weightG != null ? weightDisplay(rec.weightG, "g") : null;
  const price = rec.price ? formatPrice(tPricing, rec.price.amount, rec.price.currency) : null;

  return (
    <div className="group border-border bg-background hover:border-foreground/20 relative rounded-xl border transition-colors">
      <div className="flex flex-col gap-1.5 p-3 @xl:gap-2 @xl:p-3.5">
        <div className="flex items-start gap-2.5 @xl:gap-3">
          <div className="relative size-14 shrink-0 @xl:size-16">
            <Image
              src={getLensImageUrl(rec.id)}
              alt={rec.name}
              fill
              sizes="(min-width: 576px) 64px, 56px"
              style={lensImageStyle}
              className="object-contain"
              loading="lazy"
            />
            {rec.owned ? <OwnedMark form="dot" /> : null}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <h4 className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-semibold" title={rec.name}>
                <Link
                  href={lensPath(rec)}
                  prefetch={false}
                  onClick={() => track("askiris_rec_click", { lens_id: rec.id, source: "askiris" })}
                  // New tab: a same-tab navigation would discard the conversation.
                  target="_blank"
                  rel="noopener noreferrer"
                  className="after:absolute after:inset-0 after:content-['']"
                >
                  {rec.name}
                </Link>
              </h4>
              <LensActions lensId={rec.id} lensName={rec.name} compare={null} tier="inline" className="-mt-0.5 -mr-1 shrink-0" />
            </div>
            {price || weight ? (
              <div className="text-foreground flex flex-wrap items-center gap-x-2 text-xs font-medium">
                {price ? (
                  <span className="inline-flex items-baseline gap-1">
                    {tPricing.rich("priceApprox", {
                      price,
                      approx: (chunks) => <span className="text-muted-foreground font-normal">{chunks}</span>,
                    })}
                    {rec.price?.condition === "used" && (
                      <span className="text-muted-foreground">{tPricing("conditionUsed")}</span>
                    )}
                  </span>
                ) : null}
                {price && weight ? <span className="text-muted-foreground">·</span> : null}
                {weight ? (
                  <span className="inline-flex items-center gap-1">
                    <Weight className="text-muted-foreground size-3" aria-hidden />
                    {weight}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <Markdown className={REASON_CLS}>{rec.reason}</Markdown>
      </div>
    </div>
  );
}
