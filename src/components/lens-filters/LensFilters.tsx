"use client";

import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, type LucideIcon, RotateCcw, SlidersHorizontal } from "lucide-react";
import { FEATURE_ICONS } from "@/lib/feature-icons";
import type { AvailableFilterOptions, FilterState, FocusFilter, FocusMotorClass, LensType, FilterFeatureKey, FocalCategory } from "@/lib/lens/lens";
import { APERTURE_FILTER_STOPS, WEIGHT_LIMIT_PRESETS, focalCategoryPhysicalRange } from "@/lib/lens/lens";
import { OPTICAL_TRAITS, type Mount, type OpticalTrait } from "@/lib/types";
import { cn } from "@/lib/utils";
import { brandLabel } from "@/lib/lens/format";
import { PILL_INPUT_CLS, TEXT_LINK_CLS } from "@/config/ui-tokens";
import BrandFilterMenu from "@/components/lens-filters/BrandFilterMenu";
import FilterRow from "@/components/lens-filters/FilterRow";
import FilterNumberInput from "@/components/lens-filters/FilterNumberInput";
import FocalCoverageChip from "@/components/lens-filters/FocalCoverageChip";
import FilterSelectMenu from "@/components/lens-filters/FilterSelectMenu";
import ToggleChipGroup, { type ToggleChipOption } from "@/components/ui/toggle-chip-group";
import { FieldNotePopover } from "@/components/ui/field-note-popover";
import SegmentedControl, { type SegmentedLabel, type SegmentedOption } from "@/components/ui/segmented-control";
import { rowLabelClass } from "@/components/lens-filters/styles";
import { useFiltersTelemetry } from "@/components/lens-filters/LensFilters.telemetry";

interface Props {
  filters: FilterState;
  available: AvailableFilterOptions;
  mount: Mount;
  onFiltersChange: (filters: FilterState) => void;
  activeFilterCount: number;
  onReset: () => void;
  searchSlot?: ReactNode;
  /** Sits at the end of the more-filters row on desktop, or below the filter groups on mobile. */
  assistSlot: ReactNode;
}

export default function LensFilters({
  filters,
  available,
  mount,
  onFiltersChange,
  activeFilterCount,
  onReset,
  searchSlot,
  assistSlot,
}: Props) {
  const t = useTranslations("LensList");
  const tBadge = useTranslations("SpecialtyBadge");
  const tBrand = useTranslations("Brands");
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [customWeightFor, setCustomWeightFor] = useState<number | null | undefined>(undefined);
  const secondaryId = useId();

  useFiltersTelemetry(filters);

  function updateFilters<K extends keyof FilterState>(key: K, value: FilterState[K]) {
    onFiltersChange({ ...filters, [key]: value });
  }

  function toggleValue<T extends string>(values: T[], value: T) {
    return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
  }

  function toggleMultiFilter<T extends string>(
    currentValues: T[],
    value: T,
    allValues: readonly T[],
  ) {
    const next = toggleValue(currentValues, value);
    return next.length === 0 || next.length === allValues.length ? [] : next;
  }

  const allOptionLabel = t("allTypes");
  function buildSegmentedOptions<T extends string>(
    labels: Record<T, SegmentedLabel>,
    availableValues: readonly T[],
  ): SegmentedOption<T | null>[] {
    return [
      { value: null, label: { default: allOptionLabel } },
      ...(Object.keys(labels) as T[])
        .filter((value) => availableValues.includes(value))
        .map((value) => ({ value, label: labels[value] })),
    ];
  }

  // Selected brands beyond BRAND_PREVIEW_LIMIT collapse into a separate "+N" badge so the count is
  // never clipped.
  const BRAND_PREVIEW_LIMIT = 2;
  const brandJoiner = t("brandSeparator");
  const brandNames = Object.fromEntries(available.brands.map((b) => [b, brandLabel(tBrand, b)]));
  const selectedBrandNames = filters.brands.map((b) => brandNames[b] ?? b);
  const brandExtraCount = Math.max(0, selectedBrandNames.length - BRAND_PREVIEW_LIMIT);
  const brandTriggerLabel =
    selectedBrandNames.length === 0
      ? t("brand")
      : selectedBrandNames.slice(0, BRAND_PREVIEW_LIMIT).join(brandJoiner);
  const brandOptions: ToggleChipOption<string>[] = available.brands.map((brand) => ({
    key: brand,
    label: brandLabel(tBrand, brand),
  }));
  const brandRow = (
    <div className="flex items-center gap-2 sm:items-start sm:gap-2.5">
      <div className="min-w-0 flex-1">
        <div className="sm:hidden">
          <BrandFilterMenu
            brands={available.brands}
            selected={filters.brands}
            brandLabels={brandNames}
            allLabel={allOptionLabel}
            triggerLabel={brandTriggerLabel}
            extraCount={brandExtraCount}
            onToggle={(brand) =>
              updateFilters("brands", toggleMultiFilter(filters.brands, brand, available.brands))
            }
            onClear={() => updateFilters("brands", [])}
          />
        </div>
        <div className="hidden sm:flex sm:items-start sm:gap-2.5">
          <span className={rowLabelClass}>{t("brand")}</span>
          <div className="min-w-0 flex-1">
            <ToggleChipGroup
              allOption={{ label: allOptionLabel, selected: filters.brands.length === 0, onSelect: () => updateFilters("brands", []) }}
              options={brandOptions}
              selection="multiple"
              selectedKeys={filters.brands}
              onToggle={(brand) =>
                updateFilters("brands", toggleMultiFilter(filters.brands, brand, available.brands))
              }
            />
          </div>
        </div>
      </div>
      <div className="shrink-0">{searchSlot}</div>
    </div>
  );

  const typeLabels: Record<LensType, SegmentedLabel> = {
    prime: { default: t("primes"), mobile: t("primesMobile") },
    zoom: { default: t("zooms"), mobile: t("zoomsMobile") },
  };

  const typeRow = (
    <FilterRow label={t("lensType")} className="min-w-0 flex-1 sm:flex-none">
      <SegmentedControl
        ariaLabel={t("lensType")}
        options={buildSegmentedOptions(typeLabels, available.types)}
        value={filters.typeFilter}
        onChange={(v) => updateFilters("typeFilter", v)}
        layout="paired"
      />
    </FilterRow>
  );

  const focusLabels: Record<FocusFilter, SegmentedLabel> = {
    auto: { default: t("focusAuto"), mobile: t("focusAutoMobile") },
    manual: { default: t("focusManual"), mobile: t("focusManualMobile") },
  };

  const focusRow = (
    <FilterRow label={t("focusFilter")} className="min-w-0 flex-1 sm:flex-none">
      <SegmentedControl
        ariaLabel={t("focusFilter")}
        options={buildSegmentedOptions(focusLabels, available.focusModes)}
        value={filters.focusFilter}
        onChange={(v) => updateFilters("focusFilter", v)}
        layout="paired"
      />
    </FilterRow>
  );

  const focalOptions: ToggleChipOption<FocalCategory>[] = available.focalCategories.map((key) => ({
    key,
    label: t(`category-${key}`),
    hint: focalCategoryPhysicalRange(key, mount),
  }));
  const customFocal = filters.focalLength;
  const focalRow = (
    <FilterRow label={t("focalLength")}>
      <div role="group" aria-label={t("focalLength")} className="min-w-0 flex-1">
        <ToggleChipGroup
          allOption={{
            label: allOptionLabel,
            selected: filters.focalCategory === null && customFocal?.value == null,
            onSelect: () => onFiltersChange({ ...filters, focalCategory: null, focalLength: null }),
          }}
          options={focalOptions}
          selection="single"
          selectedKey={filters.focalCategory}
          onSelect={(focalCategory) => onFiltersChange({ ...filters, focalLength: null, focalCategory })}
        >
          <FocalCoverageChip
            value={customFocal}
            onChange={(focalLength) => onFiltersChange({ ...filters, focalCategory: null, focalLength })}
          />
        </ToggleChipGroup>
      </div>
    </FilterRow>
  );

  const apertureOptions = [
    { value: "all", label: t("anyAperture") },
    ...APERTURE_FILTER_STOPS.map((value) => ({ value: String(value), label: t("apertureOrFaster", { aperture: value }) })),
  ];
  const apertureRow = (
    <FilterRow label={<span className="inline-flex items-center gap-1.5">{t("sortAperture")}<FieldNotePopover note={t("apertureWideEnd")} /></span>} className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FilterSelectMenu
          label={t("sortAperture")}
          value={filters.maxAperture === null ? "all" : String(filters.maxAperture)}
          options={apertureOptions}
          active={filters.maxAperture !== null}
          onChange={(value) => updateFilters("maxAperture", value === "all" ? null : Number(value))}
        />
      </div>
    </FilterRow>
  );
  const weightLimit = filters.weightLimit;
  const isPresetWeight = WEIGHT_LIMIT_PRESETS.some((value) => value === weightLimit);
  const customWeight = (weightLimit !== null && !isPresetWeight) || (customWeightFor !== undefined && customWeightFor === weightLimit);
  const weightOptions = [
    { value: "all", label: t("noWeightLimit") },
    ...WEIGHT_LIMIT_PRESETS.map((grams) => ({ value: String(grams), label: t("weightAtMost", { grams }) })),
    { value: "custom", label: t("custom") },
  ];
  const weightRow = (
    <FilterRow label={t("weightLimit")} className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FilterSelectMenu
          label={t("weightLimit")}
          value={customWeight ? "custom" : weightLimit === null ? "all" : String(weightLimit)}
          options={weightOptions}
          active={weightLimit !== null}
          onChange={(value) => {
            setCustomWeightFor(value === "custom" ? null : undefined);
            updateFilters("weightLimit", value === "all" || value === "custom" ? null : Number(value));
          }}
        />
        {customWeight && (
          <label className={PILL_INPUT_CLS}>
            <FilterNumberInput
              key={weightLimit}
              label={t("weightInput")}
              value={weightLimit}
              placeholder={t("weightPlaceholder")}
              invalidLabel={t("positiveNumber")}
              width="fixed"
              inputRef={undefined}
              onCommit={(value) => { setCustomWeightFor(value); updateFilters("weightLimit", value); }}
            />
            <span className="text-xs text-zinc-500">g</span>
          </label>
        )}
      </div>
    </FilterRow>
  );

  const filterOptions = [
    { value: "all", label: t("anyFilterSize") },
    ...available.filterSizes.map((mm) => ({ value: String(mm), label: t("filterSizeMm", { mm }) })),
  ];
  const filterRow =
    available.filterSizes.length > 0 ? (
      <FilterRow label={t("filterSize")} className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <FilterSelectMenu
            label={t("filterSize")}
            value={filters.filterMm === null ? "all" : String(filters.filterMm)}
            options={filterOptions}
            active={filters.filterMm !== null}
            onChange={(value) => updateFilters("filterMm", value === "all" ? null : Number(value))}
          />
        </div>
      </FilterRow>
    ) : null;

  const featureMeta: Record<FilterFeatureKey, {label: string; icon: LucideIcon}> = {
    ois: { label: t("featureOis"), icon: FEATURE_ICONS.ois },
    wr: { label: t("featureWr"), icon: FEATURE_ICONS.wr },
    apertureRing: { label: t("featureApertureRing"), icon: FEATURE_ICONS.apertureRing },
    powerZoom: { label: t("featurePowerZoom"), icon: FEATURE_ICONS.powerZoom },
    internalZoom: { label: t("featureInternalZoom"), icon: FEATURE_ICONS.internalZoom },
  };

  const featureOptions: ToggleChipOption<FilterFeatureKey>[] = available.features.map((key) => ({
    key,
    label: featureMeta[key].label,
    icon: featureMeta[key].icon,
  }));

  const featuresRow =
    available.features.length > 0 ? (
      <FilterRow label={t("features")}>
        <ToggleChipGroup
          options={featureOptions}
          selection="multiple"
          selectedKeys={filters.features}
          onToggle={(key) => updateFilters("features", toggleValue(filters.features, key))}
        />
      </FilterRow>
    ) : null;

  const opticalMobileLabels: Partial<Record<OpticalTrait, string>> = {
    tilt: tBadge("tiltMobile"),
    shift: tBadge("shiftMobile"),
  };
  const opticalLabels = Object.fromEntries(
    OPTICAL_TRAITS.map((trait) => [trait, { default: tBadge(trait), mobile: opticalMobileLabels[trait] }]),
  ) as Record<OpticalTrait, SegmentedLabel>;

  const opticalRow =
    available.opticalTraits.length > 0 ? (
      <FilterRow label={t("opticalTraitFilter")}>
        <SegmentedControl
          ariaLabel={t("opticalTraitFilter")}
          options={buildSegmentedOptions(opticalLabels, available.opticalTraits)}
          value={filters.opticalTrait}
          onChange={(v) => updateFilters("opticalTrait", v)}
          layout="wrap"
        />
      </FilterRow>
    ) : null;

  const motorLabels: Record<FocusMotorClass, SegmentedLabel> = {
    linear: { default: t("motorLinear"), mobile: t("motorLinearMobile") },
    stepping: { default: t("motorStepping"), mobile: t("motorSteppingMobile") },
    dc: { default: t("motorDc"), mobile: t("motorDcMobile") },
    other: { default: t("motorOther") },
  };

  const motorRow =
    available.focusMotorClasses.length > 0 ? (
      <FilterRow label={t("focusMotorFilter")}>
        <SegmentedControl
          ariaLabel={t("focusMotorFilter")}
          options={buildSegmentedOptions(motorLabels, available.focusMotorClasses)}
          value={filters.focusMotorClass}
          onChange={(v) => updateFilters("focusMotorClass", v)}
          layout="wrap"
        />
      </FilterRow>
    ) : null;

  const moreFiltersCount = [
    filters.maxAperture !== null,
    filters.weightLimit !== null,
    filters.filterMm !== null,
    filters.features.length > 0,
    filters.opticalTrait !== null,
    filters.focusMotorClass !== null,
  ].filter(Boolean).length;
  const filtersToggle = (
    <button
      type="button"
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] sm:min-h-0",
        "text-zinc-700 transition-colors hover:text-zinc-900",
      )}
      onClick={() => setSecondaryOpen((v) => !v)}
      aria-expanded={secondaryOpen}
      aria-controls={secondaryId}
    >
      <SlidersHorizontal className="size-3.5" />
      <span className={TEXT_LINK_CLS}>
        {secondaryOpen ? t("fewerFilters") : t("moreFilters")}
      </span>
      <ChevronDown
        className={cn(
          "size-3.5 transition-transform duration-200",
          secondaryOpen && "rotate-180",
        )}
      />
      {moreFiltersCount > 0 && !secondaryOpen && (
        <span aria-hidden="true" className="inline-flex size-4 items-center justify-center rounded-full bg-zinc-900 font-mono text-[9px] font-bold leading-none text-white">
          {moreFiltersCount}
        </span>
      )}
    </button>
  );

  const filtersMetaRow = (
    <div className="flex items-center gap-2 sm:gap-4">
      {filtersToggle}
      {activeFilterCount > 0 && (
        <>
          <span className="text-[12px] text-zinc-300">·</span>
          <button
            type="button"
            onClick={() => { setCustomWeightFor(undefined); onReset(); }}
            aria-label={t("reset")}
            className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-rose-800 hover:text-rose-900"
          >
            <span className="inline-flex items-center gap-1.5 underline underline-offset-4 decoration-rose-200">
              <RotateCcw size={11} />
              {t("reset")}
            </span>
            <span aria-hidden="true" className="inline-flex size-4 items-center justify-center rounded-full bg-rose-800 font-mono text-[9px] font-bold leading-none text-white">
              {activeFilterCount}
            </span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-col gap-3.5 sm:gap-3">
        {brandRow}
        <div className="flex gap-2 sm:flex-col sm:gap-3">
          {typeRow}
          {focusRow}
        </div>
        {focalRow}
      </div>

      <div className="mt-3.5 grid grid-cols-1 sm:mt-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-x-3">
        <div className={cn("sm:col-start-1 sm:row-start-1 sm:my-1.5", secondaryOpen && "sm:col-span-2")}>{filtersMetaRow}</div>

        <div
          id={secondaryId}
          inert={!secondaryOpen}
          className={cn(
            "grid overflow-hidden transition-[grid-template-rows] duration-500 ease-in-out sm:col-span-2 sm:row-start-2",
            secondaryOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-3.5 pt-3 pb-1 sm:gap-3">
              <div className="grid grid-cols-2 gap-2 max-sm:[&>div>span]:min-h-3.5 sm:flex sm:flex-col sm:gap-3">
                {apertureRow}
                {weightRow}
                {filterRow}
              </div>
              {featuresRow}
              {opticalRow}
              {motorRow}
            </div>
          </div>
        </div>

        <div
          className={cn(
            "grid overflow-hidden transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none sm:block sm:overflow-visible sm:transition-none",
            secondaryOpen
              ? "sm:col-span-2 sm:row-start-3"
              : "sm:col-start-2 sm:row-start-1 sm:my-1.5",
            assistSlot ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden sm:overflow-visible">
            {assistSlot ? (
              <div
                className={cn(
                  "pt-3",
                  secondaryOpen
                    ? "sm:pt-3.5"
                    : "sm:flex sm:items-center sm:gap-3 sm:pt-0",
                )}
              >
                {!secondaryOpen && (
                  <span
                    aria-hidden="true"
                    className="hidden h-3.5 w-px shrink-0 bg-zinc-200 sm:inline-block"
                  />
                )}
                {assistSlot}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
