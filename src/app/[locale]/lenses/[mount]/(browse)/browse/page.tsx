import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getLensesByMount } from "@/lib/lens/data";
import { urlSegmentToMount } from "@/lib/mount";
import LensIndexShell from "@/components/browse/LensIndexShell";
import LensListClient from "@/components/browse/LensListClient";
import LensListSkeleton from "@/components/browse/LensListSkeleton";
import { buildAlternates, defaultOgImages } from "@/lib/seo";
import { notFound } from "next/navigation";

type Params = Promise<{ locale: string; mount: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { locale, mount } = await params;
  const t = await getTranslations({ locale, namespace: "LensList" });
  const resolvedMount = urlSegmentToMount(mount);

  if (!resolvedMount) {
    return {
      title: t("title"),
      alternates: buildAlternates(locale, `lenses/${mount}/browse`),
    };
  }

  const lenses = getLensesByMount(resolvedMount, locale);
  const brandCount = new Set(lenses.map((l) => l.brand)).size;
  const title =
    resolvedMount === "X"
      ? { absolute: t("seoTitleX") }
      : t("metaTitleG", { count: lenses.length });
  const description =
    resolvedMount === "X"
      ? t("metaDescX", { count: lenses.length, brandCount })
      : t("metaDescG", { count: lenses.length });

  return {
    title,
    description,
    openGraph: {
      title: typeof title === "string" ? `${title} | Atlens` : title.absolute,
      description,
      images: defaultOgImages(),
    },
    alternates: buildAlternates(locale, `lenses/${mount}/browse`),
  };
}

export default async function LensesPage({ params }: { params: Params }) {
  const { locale, mount } = await params;
  setRequestLocale(locale);
  const resolvedMount = urlSegmentToMount(mount);
  if (!resolvedMount) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "LensList" });
  const allLenses = getLensesByMount(resolvedMount, locale);
  const h1Title = t(resolvedMount === "X" ? "metaTitleX" : "metaTitleG", { count: allLenses.length });

  return (
    <>
      {/* sr-only h1: the prerendered response is the Suspense fallback, which has no heading. */}
      <h1 className="sr-only">{h1Title}</h1>
      <LensIndexShell
        mount={resolvedMount}
        active="browse"
        className="pb-[max(6rem,calc(var(--compare-bar-height,0px)+2rem))]"
      >
        <Suspense fallback={<LensListSkeleton />}>
          <LensListClient lenses={allLenses} />
        </Suspense>
      </LensIndexShell>
    </>
  );
}
