"use client";

import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { MenuCheckboxItem, MenuPopup, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { PILL_ACTIVE_CLS, PILL_MENU_IDLE_CLS, PILL_MENU_TRIGGER_CLS } from "@/config/ui-tokens";

function CheckboxIndicator({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
        checked
          ? "border-zinc-900 bg-zinc-900"
          : "border-zinc-300",
      )}
    >
      {checked ? <Check className="size-3 text-white" /> : null}
    </span>
  );
}

interface BrandFilterMenuProps {
  brands: string[];
  selected: string[];
  brandLabels: Record<string, string>;
  allLabel: string;
  triggerLabel: string;
  extraCount: number;
  onToggle: (brand: string) => void;
  onClear: () => void;
}

export default function BrandFilterMenu({
  brands,
  selected,
  brandLabels,
  allLabel,
  triggerLabel,
  extraCount,
  onToggle,
  onClear,
}: BrandFilterMenuProps) {
  const hasSelection = selected.length > 0;

  return (
    <MenuRoot>
      <MenuTrigger
        className={cn(
          hasSelection ? PILL_ACTIVE_CLS : PILL_MENU_IDLE_CLS,
          PILL_MENU_TRIGGER_CLS,
          "min-w-36 sm:min-w-28",
        )}
      >
        <span className="min-w-0 truncate text-left">{triggerLabel}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {extraCount > 0 ? <span className="tabular-nums">+{extraCount}</span> : null}
          <ChevronDown className="size-3.5 transition-transform duration-200 data-[popup-open]:rotate-180" />
        </span>
      </MenuTrigger>
      <MenuPopup variant="inset" align="start" className="min-w-[18rem] max-w-[min(22rem,calc(100vw-1rem))]" label={triggerLabel}>
        <MenuCheckboxItem
          checked={!hasSelection}
          onCheckedChange={() => {
            if (hasSelection) {
              onClear();
            }
          }}
        >
          <CheckboxIndicator checked={!hasSelection} />
          <span className="text-zinc-800">{allLabel}</span>
        </MenuCheckboxItem>
        <MenuSeparator inset />
        <div className="grid grid-cols-2">
          {brands.map((brand) => {
            const isChecked = selected.includes(brand);
            return (
              <MenuCheckboxItem key={brand} checked={isChecked} onCheckedChange={() => onToggle(brand)}>
                <CheckboxIndicator checked={isChecked} />
                <span className="truncate text-zinc-800">{brandLabels[brand] ?? brand}</span>
              </MenuCheckboxItem>
            );
          })}
        </div>
      </MenuPopup>
    </MenuRoot>
  );
}
