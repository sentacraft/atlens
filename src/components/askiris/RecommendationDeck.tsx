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
import { cn } from "@/lib/utils";

/** What one card shows. `pending`: drawn from a call still in flight, before its specs arrive. */
export type DeckItem = Pick<Recommendation, "id" | "mount" | "name" | "reason" | "owned"> &
  Partial<Pick<Recommendation, "weightG" | "price" | "af">> & { pending?: boolean };

export default function RecommendationDeck({
  items,
  animate,
}: {
  items: DeckItem[];
  /** Each card fades in as it is first added. */
  animate: boolean;
}) {
  return (
    // Columns follow the chat's own width, not the screen's: the side panel is narrow on any screen.
    <div className="@container">
      <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @xl:gap-3">
        {items.map((item) => (
          <RecommendationCard key={item.id} rec={item} animate={animate} />
        ))}
      </div>
    </div>
  );
}

const CARD_ENTRANCE_CLS =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300";

const REASON_CLS =
  "text-muted-foreground text-xs leading-normal [&_p]:m-0 [&_strong]:text-foreground [&_strong]:font-medium";

// EVAL MIRROR: `formatCard` in eval/promptfoo/provider.mjs hand-writes what the judges read
// for a card.
function RecommendationCard({ rec, animate }: { rec: DeckItem; animate: boolean }) {
  const tPricing = useTranslations("Pricing");
  const tAskIris = useTranslations("AskIris");
  const weight = rec.weightG != null ? weightDisplay(rec.weightG, "g") : null;
  const price = rec.price ? formatPrice(tPricing, rec.price.amount, rec.price.currency) : null;
  const isManual = rec.af === false;

  return (
    <div
      className={cn(
        "group border-border bg-background hover:border-foreground/20 relative rounded-xl border transition-colors",
        animate && CARD_ENTRANCE_CLS,
      )}
    >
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
            {rec.pending || price || weight || isManual ? (
              // The minimum height holds the line while pending, so the card does not jump when specs arrive.
              <div className="text-foreground flex min-h-4 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium">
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
                {isManual ? (
                  <span className="bg-muted text-muted-foreground inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] leading-none font-medium">
                    {tAskIris("manualFocus")}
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
