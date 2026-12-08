"use client";

import { useTranslations } from "next-intl";
import { ArrowDownWideNarrow, ArrowUp, ArrowDown, ChevronDown } from "lucide-react";
import type { SortKey } from "@/lib/lens/lens";
import { MenuPopup, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";

interface Props {
  sort: SortKey;
  sortDir: "asc" | "desc";
  onSortChange: (sort: SortKey) => void;
  onToggleDir: () => void;
}

export default function LensSortControl({
  sort,
  sortDir,
  onSortChange,
  onToggleDir,
}: Props) {
  const t = useTranslations("LensList");

  const sortOptions = [
    { value: "focalLength", label: t("sortFocalLength") },
    { value: "maxAperture", label: t("sortAperture") },
    { value: "weightG", label: t("sortWeight") },
    { value: "length", label: t("sortLength") },
  ] as const satisfies readonly { value: SortKey; label: string }[];

  return (
    <div className="inline-flex h-9 items-stretch overflow-hidden rounded-xl border border-zinc-200/70 bg-white/80 shadow-sm shadow-zinc-950/[0.02]">
      <MenuRoot>
        <MenuTrigger
          id="results-sort"
          className="flex h-full w-fit items-center justify-between gap-2 px-3 text-[12px] whitespace-nowrap select-none outline-none transition-colors hover:bg-zinc-50/50 focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-zinc-100 sm:text-[13px]"
        >
          <ArrowDownWideNarrow className="size-3.5 shrink-0 text-zinc-900" />
          <span className="flex flex-1 text-left">{sortOptions.find((option) => option.value === sort)?.label}</span>
          <ChevronDown className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
        </MenuTrigger>
        <MenuPopup
          align="end"
          sideOffset={5}
          className="min-w-(--anchor-width) rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.06)]"
          title={t("sortBy")}
        >
          <MenuRadioGroup value={sort} onValueChange={onSortChange} aria-label={t("sortBy")}>
            {sortOptions.map((option) => (
              <MenuRadioItem
                key={option.value}
                value={option.value}
                className="sm:text-[12px] sm:text-zinc-500 sm:data-checked:text-zinc-900"
              >
                {option.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </MenuRoot>
      <div className="w-px self-stretch bg-zinc-200" />
      <button
        type="button"
        className="inline-flex items-center px-3 hover:bg-zinc-50/50"
        onClick={onToggleDir}
        aria-label={sortDir === "asc" ? t("sortAsc") : t("sortDesc")}
      >
        {sortDir === "asc" ? (
          <ArrowUp className="size-3.5" />
        ) : (
          <ArrowDown className="size-3.5" />
        )}
      </button>
    </div>
  );
}
