"use client";

import { Suspense, useCallback, useState, useMemo, useRef, useLayoutEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Link, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  filterLenses,
  sortLenses,
  selectPhotoLenses,
  getAvailableFilterOptions,
  defaultFilters,
  MAX_COMPARE,
} from "@/lib/lens/lens";
import type { Lens } from "@/lib/types";
import { parseFilters, writeFiltersToUrl as setFilters } from "@/lib/url/filter-params";
import { useCompare } from "@/context/CompareProvider";
import { useUiHookAttr } from "@/context/TestHookProvider";
import { useEffectiveMount } from "@/hooks/useMountParam";
import { PageFloatingActions } from "@/components/CornerDock";
import LensCard from "@/components/lens/LensCard";
import LensFilters from "@/components/lens-filters/LensFilters";
import LensSortControl from "@/components/browse/LensSortControl";
import LensSearchDialog, { suggestMissingLens } from "@/components/browse/LensSearchDialog";
import AskIrisEntry from "@/components/iris/AskIrisEntry";
import Iris from "@/components/iris/Iris";
import AiTag from "@/components/iris/AiTag";
import { IRIS_NAV } from "@/config/iris-config";
import { useIris } from "@/context/IrisPanelProvider";
import { ArrowRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACTION_OUTLINE_CLS, LENS_GRID_CLS, SEARCH_TRIGGER_CLS } from "@/config/ui-tokens";
import { aboutPath, collectionPath, lensPath } from "@/lib/url/routes";
import { CINE_COLLECTION_SLUG } from "@/lib/collections";
import { mountHasCollections } from "@/lib/mount";
import { usePageQuestions } from "@/components/iris/usePageQuestions";
import { tagIris } from "@/components/iris/AiTag";

interface LensListClientProps {
  lenses: Lens[];
}

// Isolating useSearchParams behind a zero-UI Suspense boundary lets the static prerender emit
// the default lens grid instead of bailing out to a skeleton until client JS hydrates.
function BrowseSearchParamsSync({ onSync }: { onSync: (search: string) => void }) {
  const search = useSearchParams().toString();
  useLayoutEffect(() => {
    onSync(search);
  }, [search, onSync]);
  return null;
}

/** The filters, result count and card grid of the browse page; its page supplies the section tabs around it. */
export default function LensListClient({ lenses }: LensListClientProps) {
  const t = useTranslations("LensList");
  const tSearch = useTranslations("Search");
  const tIris = useTranslations("IrisEntry");
  const irisQuestions = usePageQuestions();
  const hookAttr = useUiHookAttr();
  const mount = useEffectiveMount();
  const router = useRouter();
  const [urlState, setUrlState] = useState<{ search: string; synced: boolean }>({ search: "", synced: false });
  const handleSearchSync = useCallback((search: string) => {
    setUrlState((current) => (current.synced && current.search === search ? current : { search, synced: true }));
  }, []);
  const filters = useMemo(() => parseFilters(new URLSearchParams(urlState.search)), [urlState.search]);
  const [searchOpen, setSearchOpen] = useState(false);
  const { compareIds, toggle } = useCompare();
  const gridRef = useRef<HTMLDivElement>(null);

  const photoLenses = useMemo(() => selectPhotoLenses(lenses), [lenses]);
  const cineCount = lenses.length - photoLenses.length;
  const available = useMemo(() => getAvailableFilterOptions(photoLenses), [photoLenses]);

  const displayed = useMemo(
    () =>
      sortLenses(filterLenses(lenses, filters), filters.sort, filters.sortDir),
    [lenses, filters]
  );

  const activeFilterCount = [
    filters.brands.length > 0,
    filters.typeFilter !== null,
    filters.focusFilter !== null,
    filters.opticalTrait !== null,
    filters.focusMotorClass !== null,
    filters.focalCategory !== null || filters.focalLength?.value != null,
    filters.maxAperture !== null,
    filters.weightLimit !== null,
    filters.filterMm !== null,
    filters.features.length > 0,
  ].filter(Boolean).length;

  function handleSelectLens(lens: Lens) {
    setSearchOpen(false);
    router.push(lensPath(lens));
  }

  function clearAllFilters() {
    setFilters(defaultFilters);
  }

  const shownRef = useRef<Lens[] | null>(null);
  useLayoutEffect(() => {
    // Only a new filter or sort fades the grid; the list that first mounts (including after the
    // initial URL sync) and a strict-mode replay of it do not.
    if (!urlState.synced) {
      return;
    }
    if (shownRef.current === null) {
      shownRef.current = displayed;
      return;
    }
    if (shownRef.current === displayed) {
      return;
    }
    shownRef.current = displayed;
    const grid = gridRef.current;
    if (!grid) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    grid.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 300,
      easing: "ease-out",
    });
  }, [displayed, urlState.synced]);

  return (
    <>
      <Suspense fallback={null}>
        <BrowseSearchParamsSync onSync={handleSearchSync} />
      </Suspense>
      <div className="pt-4">
        <LensFilters
          filters={filters}
          available={available}
          mount={mount}
          onFiltersChange={setFilters}
          activeFilterCount={activeFilterCount}
          onReset={clearAllFilters}
          telemetryReady={urlState.synced}
          assistSlot={displayed.length > 0 && <BrowseIrisPrompt />}
          searchSlot={
            <>
              <button type="button" onClick={() => setSearchOpen(true)} className={cn(SEARCH_TRIGGER_CLS, "sm:h-10")}>
                <Search className="h-4 w-4" />
                {tSearch("browseTrigger")}
              </button>
              <LensSearchDialog
                open={searchOpen}
                onOpenChange={setSearchOpen}
                lenses={lenses}
                title={tSearch("title")}
                resultAction={() => ({ label: tSearch("view") })}
                onSelect={handleSelectLens}
                afterResults={suggestMissingLens}
              />
            </>
          }
        />
      </div>

      <div className="border-t border-zinc-100 mt-4 pt-4 mb-2 sm:mb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2.5">
            <p className="whitespace-nowrap text-sm text-zinc-500">
              {t.rich("resultsCount", {
                count: displayed.length,
                b: (chunks) => (
                  <strong className="font-medium text-zinc-700">
                    {chunks}
                  </strong>
                ),
              })}
            </p>
            <Link
              href={aboutPath("coverage")}
              className="whitespace-nowrap text-xs text-zinc-400 underline-offset-2 transition-colors hover:text-zinc-600 hover:underline"
            >
              {t("coverageLink")}
            </Link>
          </div>

          <LensSortControl
            sort={filters.sort}
            sortDir={filters.sortDir}
            onSortChange={(sort) => setFilters({ ...filters, sort })}
            onToggleDir={() => setFilters({ ...filters, sortDir: filters.sortDir === "asc" ? "desc" : "asc" })}
          />
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-6 animate-in fade-in duration-200">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-zinc-700">{t("noResults")}</p>
            <p className="text-sm text-zinc-500">{tIris.rich("emptyHint", { iris: tagIris })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={clearAllFilters} className={ACTION_OUTLINE_CLS}>
              {tIris("emptyClear")}
            </button>
            <AskIrisEntry
              id="empty"
              label={tIris("emptyLabel")}
              question={irisQuestions.noMatch(filters)}
            />
          </div>
        </div>
      ) : (
        // No content key: remounting would defeat memo(LensCard); the fade is replayed imperatively.
        <div
          ref={gridRef}
          {...hookAttr("grid")}
          className={LENS_GRID_CLS}
        >
          {displayed.map((lens, i) => (
            <LensCard
              key={lens.id}
              lens={lens}
              isSelected={compareIds.includes(lens.id)}
              selectionDisabled={
                !compareIds.includes(lens.id) &&
                compareIds.length >= MAX_COMPARE
              }
              onToggle={toggle}
              priority={i < 8}
            />
          ))}
        </div>
      )}
      {cineCount > 0 && mountHasCollections(mount) && (
        <CineCollectionPrompt count={cineCount} href={collectionPath(mount, CINE_COLLECTION_SLUG)} />
      )}

      <PageFloatingActions />
    </>
  );
}

function BrowseIrisPrompt() {
  const t = useTranslations("IrisEntry");
  const { openIris } = useIris();
  return (
    <div className="flex flex-wrap items-center justify-start gap-x-2.5 gap-y-1.5">
      <span className="text-xs text-zinc-500">{t("browseHint")}</span>
      <button
        type="button"
        onClick={() => openIris({ from: "browse" })}
        className={cn(ACTION_OUTLINE_CLS, "h-8 shrink-0 gap-2 whitespace-nowrap px-3 text-[13px]")}
      >
        <Iris config={IRIS_NAV} uid="entry-browse" size={16} />
        {t("browseLabel")}
        <AiTag />
      </button>
    </div>
  );
}

/** Where the cine lenses went: the list holds photo lenses only. Seen when filters shorten the list, or match nothing. */
function CineCollectionPrompt({ count, href }: { count: number; href: string }) {
  const t = useTranslations("LensList");
  return (
    <Link
      href={href}
      className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-dashed border-zinc-300 px-4 py-3.5 transition-colors hover:bg-zinc-50"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-zinc-900">{t("cinePromptTitle")}</span>
        <span className="text-xs text-zinc-500">{t("cinePromptBody", { count })}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-zinc-500" aria-hidden="true" />
    </Link>
  );
}
