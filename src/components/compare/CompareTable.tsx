"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNav } from "@/context/NavProvider";
import { usePwa } from "@/hooks/usePwa";
import Image from "next/image";
import { useTranslations, useLocale } from "next-intl";
import { ArrowUpRight, ChevronLeft, ChevronRight, Flag, Search, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_CLOSE_BTN_CLS, TEXT_LINK_CLS } from "@/config/ui-tokens";
import FeedbackTrigger from "@/components/feedback/FeedbackTrigger";
import { getLensUrl } from "@/lib/lens/lens";
import { BoolCell } from "@/components/ui/bool-cell";
import { FieldNotePopover } from "@/components/ui/field-note-popover";
import SpecialtyBadges from "@/components/lens/SpecialtyBadges";
import { deriveSpecialty } from "@/lib/lens/specialty";
import { useCompare } from "@/context/CompareProvider";
import { useCompareLensSearch } from "@/hooks/useCompareLensSearch";
import { MAX_COMPARE } from "@/lib/lens/lens";
import { Link } from "@/i18n/navigation";
import LensSearchDialog from "@/components/browse/LensSearchDialog";
import { lensImageStyle, getLensImageUrl } from "@/lib/lens/image";
import { buildSpecGroups, buildSpecGroupLabels, resolveSpecRow, rowPlainText } from "@/lib/lens/spec-groups";
import type { StructuredLine, ResolvedSpecRow } from "@/lib/lens/spec-groups";
import type { Lens } from "@/lib/types";
import { PriceCell } from "@/components/price/PriceCell";
import { PurchaseLinksCompact, PurchaseDisclosureCaption } from "@/components/price/PurchaseLinks";
import { buildPurchaseLinks, purchaseDisclosureKey, shouldShowDisclosure } from "@/lib/purchase/links";
import { useCountryCode } from "@/hooks/useCountryCode";
import { useIsMobileDevice } from "@/hooks/useViewport";
import { pickPriceEntry } from "@/lib/lens/pricing";
import { lensDisplayName, lensSubtitleLine, brandLabel } from "@/lib/lens/format";
import { lensPath } from "@/lib/url/routes";
import { DataSourceBar } from "@/components/lens/DataSource";
import { addLensFeedbackFields } from "@/lib/feedback/lens-feedback-fields";
import OwnedLensMark from "@/components/lens/OwnedLensMark";
import { CompareTechnicalImages } from "@/components/lens/TechnicalImages";
import { getTechnicalImages } from "@/lib/lens/technical-images";

function LensHeaderContent({ lens }: { lens: Lens }) {
  const tBrand = useTranslations("Brands");

  return (
    <Link
      href={lensPath(lens)}
      className="group/link flex flex-1 flex-col items-center"
    >
      <div className="mb-1 flex w-full max-w-[80px] items-center justify-center overflow-hidden rounded-xl bg-zinc-50/70 p-1.5 sm:mb-2 sm:max-w-[160px] sm:p-3">
        <div className="relative aspect-square w-full overflow-hidden">
          <Image
            src={getLensImageUrl(lens.id)}
            alt={lens.model}
            fill
            sizes="(min-width: 640px) 160px, 80px"
            style={lensImageStyle}
            className="object-contain"
            loading="eager"
          />
        </div>
      </div>

      <div className="my-1.5 flex min-h-[1.5rem] flex-wrap items-center justify-center gap-1.5">
        <span className="text-xs font-normal text-zinc-500">
          {lensSubtitleLine(brandLabel(tBrand, lens.brand), lens.series)}
        </span>
        <SpecialtyBadges {...deriveSpecialty(lens)} />
      </div>
      <p className="mt-auto line-clamp-3 text-center font-semibold leading-snug text-zinc-900 transition-colors group-hover/link:text-zinc-600">
        {lens.model}
      </p>
      <div className="mt-1 flex h-[18px] items-center justify-center">
        <OwnedLensMark lensId={lens.id} form="inline" />
      </div>
    </Link>
  );
}

function LensHeader({
  lens,
  removeLabel,
  shiftLeftLabel,
  shiftRightLabel,
  canShiftLeft,
  canShiftRight,
  onRemove,
  onShiftLeft,
  onShiftRight,
}: {
  lens: Lens;
  removeLabel: string;
  shiftLeftLabel: string;
  shiftRightLabel: string;
  canShiftLeft: boolean;
  canShiftRight: boolean;
  onRemove: () => void;
  onShiftLeft: () => void;
  onShiftRight: () => void;
}) {
  return (
    <th className="group relative z-20 h-px align-top border-l border-zinc-200 bg-zinc-50 px-3 py-1 text-left transition-colors sm:py-1.5 sm:group-hover:bg-zinc-100">
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-1 transition-opacity sm:absolute sm:inset-x-3 sm:top-1.5 sm:z-10 sm:opacity-0 sm:group-hover:opacity-100">
          <button
            type="button"
            onClick={onRemove}
            aria-label={removeLabel}
            className={cn(ICON_CLOSE_BTN_CLS, "h-8 w-8")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <div className="ml-auto flex items-center gap-3 sm:gap-2">
            <button
              type="button"
              onClick={onShiftLeft}
              disabled={!canShiftLeft}
              aria-label={shiftLeftLabel}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors active:bg-zinc-200 active:text-zinc-800 hover:bg-zinc-200 hover:text-zinc-700 disabled:cursor-default disabled:opacity-30 disabled:active:bg-transparent disabled:hover:bg-transparent sm:text-zinc-500"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onShiftRight}
              disabled={!canShiftRight}
              aria-label={shiftRightLabel}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors active:bg-zinc-200 active:text-zinc-800 hover:bg-zinc-200 hover:text-zinc-700 disabled:cursor-default disabled:opacity-30 disabled:active:bg-transparent disabled:hover:bg-transparent sm:text-zinc-500"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="mt-1 flex flex-1 flex-col text-center sm:mt-0">
          <LensHeaderContent lens={lens} />
        </div>

      </div>
    </th>
  );
}

function EmptyLensHeader({
  lenses,
  addLensLabel,
}: {
  lenses: Lens[];
  addLensLabel: string;
}) {
  const search = useCompareLensSearch();
  return (
    // h-px lets children use h-full inside a table cell.
    <th className="h-px align-top border-l border-zinc-200 bg-zinc-50 p-2">
      <button
        type="button"
        onClick={search.openSearch}
        className="group flex h-full min-h-[110px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/60 text-center text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-zinc-100/70 hover:text-zinc-900"
      >
        <Search className="h-6 w-6 opacity-40 transition-opacity group-hover:opacity-70" />
        <span className="text-xs font-medium">{addLensLabel}</span>
      </button>
      <LensSearchDialog {...search.dialogProps} lenses={lenses} />
    </th>
  );
}

interface Props {
  allLenses: Lens[];
  minColumns?: number;
}

const LABEL_COLUMN_WIDTH = "6rem";
const LENS_COLUMN_MIN_WIDTH = "9rem";

export default function CompareTable({ allLenses, minColumns = 0 }: Props) {
  const t = useTranslations("Compare");
  const td = useTranslations("LensDetail");
  const tBrand = useTranslations("Brands");
  const tPricing = useTranslations("Pricing");
  const tPurchase = useTranslations("Purchase");
  const locale = useLocale();
  const countryCode = useCountryCode();
  const isMobileDevice = useIsMobileDevice();
  const { compareIds, reorder, remove } = useCompare();
  const orderedLenses = compareIds
    .map((id) => allLenses.find((lens) => lens.id === id))
    .filter((lens): lens is Lens => lens !== undefined);

  const emptySlotCount = Math.max(0, minColumns - orderedLenses.length);

  const allPurchaseLinks = orderedLenses.flatMap((l) =>
    buildPurchaseLinks(l, locale, countryCode, undefined, isMobileDevice),
  );
  const hasAnyPurchaseLinks = allPurchaseLinks.length > 0;
  const hasAffiliate = hasAnyPurchaseLinks && allPurchaseLinks.some((l) => l.isAffiliate);
  const showDisclosure = shouldShowDisclosure(hasAnyPurchaseLinks, hasAffiliate, locale);

  const valueCellLabels = useMemo(() => ({
    yes: td("yes"),
    no: td("no"),
    partial: td("partial"),
    unknown: td("unknown"),
    missing: td("missing"),
  }), [td]);

  function handleShiftLens(lensId: string, direction: -1 | 1) {
    const fromIndex = compareIds.indexOf(lensId);
    const toIndex = fromIndex + direction;

    reorder(fromIndex, toIndex);
  }

  const allGroups = useMemo(() => buildSpecGroups(buildSpecGroupLabels(td), { opticalImages: true }), [td]);

  const resolvedPerLens = useMemo(() => {
    const map = new Map<string, Map<string, ResolvedSpecRow>>();
    for (const lens of orderedLenses) {
      const rowMap = new Map<string, ResolvedSpecRow>();
      for (const group of allGroups) {
        for (const row of group.rows) {
          const resolved = resolveSpecRow(row, lens);
          if (resolved) {
            rowMap.set(row.label, resolved);
          }
        }
      }
      map.set(lens.id, rowMap);
    }
    return map;
  }, [allGroups, orderedLenses]);

  const visibleGroups = useMemo(
    () =>
      allGroups
        .map((group) => ({
          ...group,
          rows: group.rows.filter((row) =>
            orderedLenses.some((l) => resolvedPerLens.get(l.id)?.has(row.label))
          ),
        }))
        .filter((group) => group.rows.length > 0),
    [allGroups, orderedLenses, resolvedPerLens]
  );

  const imageSets = {
    mtf: orderedLenses.map((lens) => ({ id: lens.id, model: lens.model, mount: lens.mount, images: getTechnicalImages(lens, "mtf") })).filter((set) => set.images.length > 0),
    "optical-construction": orderedLenses.map((lens) => ({ id: lens.id, model: lens.model, mount: lens.mount, images: getTechnicalImages(lens, "optical-construction") })).filter((set) => set.images.length > 0),
  };
  const totalColSpan = orderedLenses.length + 1 + emptySlotCount;
  const { lockNav } = useNav();
  const isPwa = usePwa();

  const theadRef = useRef<HTMLTableSectionElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const phantomInnerRef = useRef<HTMLDivElement>(null);
  const [showPhantom, setShowPhantom] = useState(false);
  const [colWidths, setColWidths] = useState<number[]>([]);

  useEffect(() => {
    const thead = theadRef.current;
    if (!thead) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setShowPhantom(!entry.isIntersecting),
      { root: null, rootMargin: "0px", threshold: 0 },
    );
    observer.observe(thead);
    return () => observer.disconnect();
  }, []);

  const phantomVisible = showPhantom && orderedLenses.length > 0;

  useEffect(() => {
    if (!isPwa) {
      lockNav(phantomVisible);
    }
  }, [phantomVisible, lockNav, isPwa]);

  useEffect(() => {
    const container = containerRef.current;
    const thead = theadRef.current;
    if (!container || !thead) {
      return;
    }

    const update = () => {
      const row = thead.querySelector("tr");
      if (row) {
        const cells = row.querySelectorAll("th");
        setColWidths(Array.from(cells).map((c) => c.getBoundingClientRect().width));
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [compareIds]);

  useEffect(() => {
    const container = containerRef.current;
    const thead = theadRef.current;
    if (!container || !thead) {
      return;
    }
    const onScroll = () => {
      if (phantomInnerRef.current) {
        phantomInnerRef.current.style.transform = `translateX(-${container.scrollLeft}px)`;
      }
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
    {/* Sticky, not fixed: it bounces with the content during iOS overscroll. */}
    <div data-testid="compare-phantom-container" className={`sticky z-20 h-0 overflow-x-clip ${isPwa ? "top-[var(--nav-height)]" : "top-[var(--safe-inset-top)] sm:top-[var(--nav-height)]"}`}>
      <div
        data-testid="compare-phantom-header"
        data-visible={String(phantomVisible)}
        className={`absolute left-0 right-0 top-0 transition-all duration-200 ${
          phantomVisible
            ? "opacity-100 translate-y-0"
            : "opacity-0 -translate-y-1 pointer-events-none"
        }`}
      >
      <div className="overflow-hidden border-b border-zinc-200 bg-white">
      <div className="flex">
        {colWidths[0] != null && (
          <div style={{ width: colWidths[0], flexShrink: 0 }} />
        )}
        <div className="flex-1 overflow-hidden">
          <div ref={phantomInnerRef} className="flex">
            {orderedLenses.map((lens, i) => (
              <div
                key={lens.id}
                style={{ width: colWidths[i + 1], flexShrink: 0 }}
                className="px-2 py-1.5 text-center"
              >
                <p className="truncate text-[10px] text-zinc-400">
                  {lensSubtitleLine(brandLabel(tBrand, lens.brand), lens.series)}
                </p>
                <Link
                  href={lensPath(lens)}
                  className="block truncate text-xs font-semibold text-zinc-900 hover:text-zinc-600"
                >
                  {lens.model}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
      </div>
    </div>
    <div>
    {orderedLenses.length > 0 && (
      <DataSourceBar
        className="rounded-t-xl border border-b-0 border-zinc-200"
        source={<span className="font-medium text-zinc-700">{t("sourceAll")}</span>}
      />
    )}
    <div
      ref={containerRef}
      className={cn(
        "isolate overflow-x-auto overflow-y-clip border border-zinc-200",
        orderedLenses.length > 0 ? "rounded-b-xl" : "rounded-xl",
      )}
    >
      <table
        className={cn("w-full table-fixed text-sm border-collapse", orderedLenses.length > 0 && "min-w-max")}
        style={
          orderedLenses.length > 0
            ? { minWidth: `calc(${LABEL_COLUMN_WIDTH} + ${orderedLenses.length} * ${LENS_COLUMN_MIN_WIDTH})` }
            : undefined
        }
      >
        <colgroup>
          <col style={{ width: LABEL_COLUMN_WIDTH }} />
          {orderedLenses.map((lens) => (
            <col key={lens.id} style={{ width: LENS_COLUMN_MIN_WIDTH }} />
          ))}
          {Array.from({ length: emptySlotCount }).map((_, i) => (
            <col key={`empty-col-${i}`} style={orderedLenses.length > 0 ? { width: LENS_COLUMN_MIN_WIDTH } : undefined} />
          ))}
        </colgroup>

        <thead ref={theadRef}>
          <tr className="border-b border-zinc-200">
            <th className="sticky left-0 z-30 bg-zinc-50 px-3 py-3">
              {orderedLenses.length === 0 && (
                <span className="text-xs text-zinc-400">
                  {t("emptyHint", { count: MAX_COMPARE })}
                </span>
              )}
            </th>
            {orderedLenses.map((lens, index) => (
              <LensHeader
                key={lens.id}
                lens={lens}
                removeLabel={t("removeLens", { model: lensDisplayName(brandLabel(tBrand, lens.brand), lens.series, lens.model) })}
                shiftLeftLabel={t("shiftLeft")}
                shiftRightLabel={t("shiftRight")}
                canShiftLeft={index > 0}
                canShiftRight={index < orderedLenses.length - 1}
                onRemove={() => remove(lens.id)}
                onShiftLeft={() => handleShiftLens(lens.id, -1)}
                onShiftRight={() => handleShiftLens(lens.id, 1)}
              />
            ))}
            {Array.from({ length: emptySlotCount }).map((_, i) => (
              <EmptyLensHeader
                key={`empty-header-${i}`}
                lenses={allLenses}
                addLensLabel={
                  orderedLenses.length === 0
                    ? i === 0 ? t("selectFirst") : t("addMore")
                    : t("addLens")
                }
              />
            ))}
          </tr>
        </thead>

        <tbody>
          {/* Disclaimers render outside the scrolling table so they wrap instead of being clipped. */}
          {orderedLenses.length > 0 && orderedLenses.some((l) => pickPriceEntry(l.pricing, locale) !== null) && (
            <React.Fragment>
              <tr className="border-b border-zinc-100 last:border-0">
                <td className="sticky left-0 z-10 px-3 py-3 bg-zinc-50 break-words align-middle">
                  <div className="flex flex-col items-end gap-0.5 text-right">
                    <span className="text-xs font-medium text-zinc-500">
                      {tPricing("rowLabel")}
                    </span>
                    {/* Only when no retailer link renders: the Check price CTA otherwise carries the caveat. */}
                    {!hasAnyPurchaseLinks && (
                      <span className="text-[11px] leading-tight text-amber-600">
                        <TriangleAlert className="inline-block align-[-0.125em] size-3 mr-0.5" aria-hidden="true" />
                        {tPricing("rowWarn")}
                      </span>
                    )}
                  </div>
                </td>
                {orderedLenses.map((lens) => {
                  const sel = pickPriceEntry(lens.pricing, locale);
                  if (!sel) {
                    return (
                      <td key={lens.id} className="px-3 py-3 text-center text-zinc-400">
                        {valueCellLabels.missing}
                      </td>
                    );
                  }
                  return (
                    <td key={lens.id} className="px-3 py-3">
                      <PriceCell lens={lens} />
                    </td>
                  );
                })}
                {Array.from({ length: emptySlotCount }).map((_, i) => (
                  <td key={`empty-price-${i}`} className="border-l border-zinc-100 bg-white" />
                ))}
              </tr>

              {hasAnyPurchaseLinks && (
                <tr className="border-b border-zinc-100 last:border-0">
                  <td className="sticky left-0 z-10 px-3 py-3 bg-zinc-50 align-middle">
                    <div className="flex items-center justify-end gap-1">
                      {showDisclosure && <FieldNotePopover note={tPurchase(purchaseDisclosureKey(locale))} />}
                      <span className="text-xs font-medium text-zinc-500">
                        {tPurchase("whereToBuy")}
                      </span>
                    </div>
                  </td>
                  {orderedLenses.map((lens) => (
                    <td key={lens.id} className="px-3 py-3">
                      <PurchaseLinksCompact lens={lens} customId="compare" className="justify-center" />
                    </td>
                  ))}
                  {Array.from({ length: emptySlotCount }).map((_, i) => (
                    <td key={`empty-buy-${i}`} className="border-l border-zinc-100 bg-white" />
                  ))}
                </tr>
              )}
            </React.Fragment>
          )}

          {orderedLenses.length > 0 && visibleGroups.map((group) => {
            return (
              <React.Fragment key={group.label}>
                <tr className="border-b border-zinc-100 bg-zinc-100/80">
                  <td colSpan={totalColSpan} className="h-8 text-center">
                    <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      {group.label}
                    </span>
                  </td>
                </tr>

                {group.rows.map((row) => {
                  let bestVal: number | null = null;
                  if (row.kind === "numeric" && row.bestDir) {
                    const vals = orderedLenses
                      .map((l) => {
                        const r = resolvedPerLens.get(l.id)?.get(row.label);
                        return r?.kind === "numeric" ? r.comparable : undefined;
                      })
                      .filter((v): v is number => v !== undefined);
                    if (vals.length > 1) {
                      bestVal =
                        row.bestDir === "min"
                          ? Math.min(...vals)
                          : Math.max(...vals);
                    }
                  }

                  return (
                    <tr
                      key={row.label}
                      className="border-b border-zinc-100 last:border-0"
                    >
                      <td className="sticky left-0 z-10 px-3 py-3 text-right text-xs font-medium text-zinc-500 bg-zinc-50 break-words">
                        <div className="flex items-center justify-end gap-1">
                          {row.labelNote && <FieldNotePopover note={row.labelNote} variant={row.labelNoteVariant} />}
                          <span>{row.label}</span>
                        </div>
                      </td>

                      {orderedLenses.map((lens) => {
                        const resolved = resolvedPerLens.get(lens.id)?.get(row.label);

                        if (!resolved) {
                          return (
                            <td
                              key={lens.id}
                              className="px-3 py-3 text-center text-zinc-400"
                            >
                              {row.kind === "text" && row.imageRole === "mtf" ? null : valueCellLabels.missing}
                            </td>
                          );
                        }

                        if (resolved.kind === "bool") {
                          return (
                            <td
                              key={lens.id}
                              className="px-3 py-3 text-center text-zinc-700"
                            >
                              <div className="flex items-center justify-center gap-1">
                                <div>
                                  <BoolCell
                                    value={resolved.boolValue}
                                    yes={valueCellLabels.yes}
                                    no={valueCellLabels.no}
                                    partial={valueCellLabels.partial}
                                    unknown={valueCellLabels.missing}
                                  />
                                  {resolved.subValue && (
                                    <p className="mt-0.5 text-[11px] leading-relaxed font-normal text-zinc-400">
                                      {resolved.subValue}
                                    </p>
                                  )}
                                </div>
                                {resolved.note && <FieldNotePopover note={resolved.note} />}
                              </div>
                            </td>
                          );
                        }

                        if (resolved.kind === "numeric") {
                          const isBest =
                            bestVal !== null && resolved.comparable === bestVal;
                          const fragment = isBest ? resolved.highlightFragment : undefined;

                          if (resolved.structuredLines && resolved.structuredLines.length > 0) {
                            return (
                              <td
                                key={lens.id}
                                className="px-3 py-3 text-center font-medium tabular-nums text-zinc-700 break-words"
                              >
                                <div className="flex items-center justify-center gap-1">
                                  <div className="flex flex-col items-center gap-0.5">
                                    {resolved.structuredLines.map(
                                      (line: StructuredLine, i: number) => {
                                        const lineHighlighted =
                                          isBest && fragment === line.value;
                                        return (
                                          <div
                                            key={i}
                                            className={`flex items-baseline gap-1 ${lineHighlighted ? "text-blue-600" : ""}`}
                                          >
                                            <span>{line.value}</span>
                                            {lineHighlighted && (
                                              <span className="text-[10px] font-semibold text-blue-500 uppercase tracking-wide">
                                                ★
                                              </span>
                                            )}
                                            {line.label && (
                                              <span
                                                className={`text-[11px] ${lineHighlighted ? "text-blue-400/70" : "text-zinc-400"}`}
                                              >
                                                ({line.label})
                                              </span>
                                            )}
                                          </div>
                                        );
                                      }
                                    )}
                                    {resolved.subValue && (
                                      <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed font-normal text-zinc-400">
                                        {resolved.subValue}
                                      </p>
                                    )}
                                  </div>
                                  {resolved.note && <FieldNotePopover note={resolved.note} />}
                                </div>
                              </td>
                            );
                          }

                          const displayVal = resolved.displayValue;
                          const usePartialHighlight =
                            isBest &&
                            fragment !== undefined &&
                            displayVal !== undefined &&
                            displayVal.includes(fragment) &&
                            displayVal !== fragment;

                          let primaryNode: React.ReactNode;
                          if (displayVal === undefined) {
                            primaryNode = valueCellLabels.missing;
                          } else if (usePartialHighlight && fragment) {
                            const idx = displayVal.indexOf(fragment);
                            const before = displayVal.slice(0, idx);
                            const after = displayVal.slice(
                              idx + fragment.length
                            );
                            primaryNode = (
                              <>
                                {before}
                                <span className="text-blue-600">
                                  {fragment}
                                </span>
                                <span className="ml-0.5 text-[10px] font-semibold text-blue-500 uppercase tracking-wide">
                                  ★
                                </span>
                                {after}
                              </>
                            );
                          } else {
                            primaryNode = (
                              <>
                                {displayVal}
                                {isBest && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-blue-500 uppercase tracking-wide">
                                    ★
                                  </span>
                                )}
                              </>
                            );
                          }

                          return (
                            <td
                              key={lens.id}
                              className={`px-3 py-3 text-center font-medium tabular-nums break-words ${
                                isBest && !usePartialHighlight
                                  ? "text-blue-600"
                                  : "text-zinc-700"
                              }`}
                            >
                              <div className="flex items-center justify-center gap-1">
                                <div>
                                  <span className="whitespace-pre-line">
                                    {primaryNode}
                                  </span>
                                  {resolved.subValue && (
                                    <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed font-normal text-zinc-400">
                                      {resolved.subValue}
                                    </p>
                                  )}
                                </div>
                                {resolved.note && <FieldNotePopover note={resolved.note} />}
                              </div>
                            </td>
                          );
                        }

                        const role = resolved.imageRole;
                        const canView = role && imageSets[role].some((set) => set.id === lens.id);
                        return (
                          <td
                            key={lens.id}
                            className="px-3 py-3 text-center text-zinc-700 break-words"
                          >
                            <div className="flex items-center justify-center gap-1">
                              <div>
                                {(resolved.displayValue || !canView) && (
                                  <span className="whitespace-pre-line">{resolved.displayValue ?? valueCellLabels.missing}</span>
                                )}
                                {resolved.subValue && (
                                  <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">
                                    {resolved.subValue}
                                  </p>
                                )}
                              </div>
                              {resolved.note && <FieldNotePopover note={resolved.note} />}
                            </div>
                            {role && canView && (
                              <div className={resolved.displayValue ? "mt-1" : undefined}>
                                <CompareTechnicalImages sets={imageSets[role]} activeId={lens.id} role={role} />
                              </div>
                            )}
                          </td>
                        );
                      })}
                      {Array.from({ length: emptySlotCount }).map((_, i) => (
                        <td
                          key={`empty-cell-${i}`}
                          className="border-l border-zinc-100 bg-white"
                        />
                      ))}
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>

        {orderedLenses.length > 0 && (
          <tfoot>
            <tr className="border-t border-zinc-200 bg-zinc-100/80">
              <td className="sticky left-0 z-10 bg-zinc-100 px-3 py-2" />
              {orderedLenses.map((lens) => {
                const url = getLensUrl(lens, locale);
                const fields = visibleGroups.flatMap((group) =>
                  group.rows
                    .map((row) => {
                      const resolved = resolvedPerLens.get(lens.id)?.get(row.label);
                      return resolved && !(resolved.kind === "text" && resolved.imageRole && !resolved.displayValue)
                        ? { label: row.label, currentValue: rowPlainText(resolved, valueCellLabels), group: group.label }
                        : null;
                    })
                    .filter((f): f is NonNullable<typeof f> => f !== null)
                );
                return (
                  <td key={lens.id} className="px-3 py-2">
                    <div className="flex flex-col items-center justify-center gap-0.5">
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap py-1 ${TEXT_LINK_CLS}`}
                        >
                          <ArrowUpRight className="h-3 w-3 shrink-0" />
                          {t("officialSite")}
                        </a>
                      )}
                      <FeedbackTrigger
                        type="data_issue"
                        context={{ lensId: lens.id, lensModel: lens.model, lensBrand: brandLabel(tBrand, lens.brand) }}
                        fields={addLensFeedbackFields(fields, lens, url ?? undefined, td)}
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap py-1 ${TEXT_LINK_CLS}`}
                      >
                        <Flag className="h-3 w-3 shrink-0" />
                        {t("reportIssue")}
                      </FeedbackTrigger>
                    </div>
                  </td>
                );
              })}
              {Array.from({ length: emptySlotCount }).map((_, i) => (
                <td key={`empty-links-${i}`} className="border-l border-zinc-200" />
              ))}
            </tr>
          </tfoot>
        )}

      </table>
    </div>
    </div>

    {showDisclosure && <PurchaseDisclosureCaption />}
    </>
  );
}
