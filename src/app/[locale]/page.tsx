import type { Metadata } from "next";
import { ArrowRight, Heart } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PAGE_GUTTER_CLS, SUPPORT_HEART_CLS, TEXT_LINK_CLS } from "@/config/ui-tokens";
import { buildAlternates } from "@/lib/seo";
import { getLensesByMount } from "@/lib/lens/data";
import { THEME_GROUPS } from "@/lib/collections";
import { buildChartPreviews, type ChartPreviews } from "@/lib/charts/previews";
import { getFeaturedCollectionsWithStats } from "@/lib/collection-stats";
import { getSupporterCredits } from "@/lib/supporters";
import { aboutPath } from "@/lib/url/routes";
import { cn } from "@/lib/utils";
import DataInfo from "@/components/DataFooter";
import HeroBrand from "@/components/mount/MountTag";
import HeroIris from "@/components/iris/HeroIris";
import Tagline from "@/components/Tagline";
import HomeHeroActions from "@/components/home/HomeHeroActions";
import HomeCharts from "@/components/home/HomeCharts";
import HomeCollections, { type FeaturedCollection } from "@/components/home/HomeCollections";
import { HomeFold, HomeIrisStage } from "@/components/home/HomeIrisStage";

type Params = Promise<{ locale: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: buildAlternates(locale, "") };
}

export default async function HomePage({ params }: { params: Params }) {
  const { locale } = await params;
  // Must run before any translation access.
  setRequestLocale(locale);

  const xLenses = getLensesByMount("X", locale);
  const gLenses = getLensesByMount("G", locale);
  const mountStats = {
    X: { lensCount: xLenses.length, brandCount: new Set(xLenses.map((l) => l.brand)).size },
    G: { lensCount: gLenses.length, brandCount: new Set(gLenses.map((l) => l.brand)).size },
  };
  const lastAddedAt =
    [...xLenses, ...gLenses]
      .map((l) => l.createdAt)
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? null;

  const tCollection = await getTranslations({ locale, namespace: "Collection" });
  const featured = getFeaturedCollectionsWithStats(locale).map(({ collection, previewLens, lensCount, brandCount }) => ({
    collection,
    previewLens,
    statsLabel: tCollection("stats", { count: lensCount, brandCount }),
  }));

  return (
    <HomeContent
      mountStats={mountStats}
      lastAddedAt={lastAddedAt}
      featured={featured}
      chartPreviews={buildChartPreviews(xLenses)}
      locale={locale}
    />
  );
}

function HomeContent({
  mountStats,
  lastAddedAt,
  featured,
  chartPreviews,
  locale,
}: {
  mountStats: { X: { lensCount: number; brandCount: number }; G: { lensCount: number; brandCount: number } };
  lastAddedAt: string | null;
  featured: FeaturedCollection[];
  chartPreviews: ChartPreviews | undefined;
  locale: string;
}) {
  const t = useTranslations("Common");
  const tSupport = useTranslations("Support");
  const credits = getSupporterCredits();

  return (
    <HomeIrisStage>
      {/* 3.5rem short of a full screen, so the charts heading shows below the hero and invites a scroll. */}
      <div className="flex min-h-[calc(var(--page-height)-3.5rem)] flex-col overflow-x-clip">
        {/* sm:pt-18 adds back the 40px the tighter gaps below take out, so the centered hero moves
            down by half of it and the data line stays where it was. */}
        <section className="relative flex flex-1 flex-col items-center justify-center px-4 py-8 text-center sm:pt-18">
          <HomeFold mode="hide" className="mb-5">
            <HeroIris />
          </HomeFold>
          <HomeFold mode="shrink">
            <h1 className="text-5xl sm:text-6xl font-bold tracking-tight text-zinc-800 font-heading group-data-[folded]:text-3xl sm:group-data-[folded]:text-4xl">
              <HeroBrand />
            </h1>
          </HomeFold>
          <HomeFold mode="hide" className="mt-2">
            <p className="text-[15px] text-zinc-500 max-w-sm sm:text-lg">
              {t("appDesc")}
            </p>
          </HomeFold>
          <HomeFold mode="move" className="relative mt-5 flex w-full flex-col items-center">
            <HomeHeroActions />
          </HomeFold>
          <HomeFold mode="hide" className="mt-0.5 sm:mt-1">
            <DataInfo mountStats={mountStats} lastAddedAt={lastAddedAt} />
          </HomeFold>
        </section>
      </div>

      <HomeFold mode="move" className="flex flex-col gap-10 pb-8 sm:gap-12">
        {chartPreviews && <HomeCharts previews={chartPreviews} />}
        <HomeCollections featured={featured} total={THEME_GROUPS.reduce((n, group) => n + group.collections.length, 0)} locale={locale} />
        <div className="flex flex-col items-center gap-4">
          {credits.hasPublicNames && (
            <div className={cn("mx-auto flex w-full max-w-6xl justify-center border-t border-zinc-100 pt-6", PAGE_GUTTER_CLS)}>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[13px] text-zinc-600">
                <Heart className={cn("size-3.5 shrink-0 fill-current", SUPPORT_HEART_CLS)} aria-hidden="true" />
                <span>{tSupport("homeCredit", { count: credits.totalCount })}</span>
                <span className="text-zinc-300" aria-hidden="true">·</span>
                <Link
                  href={aboutPath("supporters")}
                  className={cn(TEXT_LINK_CLS, "inline-flex items-center gap-1 text-[12.5px]")}
                >
                  {tSupport("viewCredits")}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
          <Tagline />
        </div>
      </HomeFold>
    </HomeIrisStage>
  );
}
