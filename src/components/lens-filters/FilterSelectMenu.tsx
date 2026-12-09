"use client";

import { ChevronDown } from "lucide-react";
import { MenuPopup, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { PILL_ACTIVE_CLS, PILL_MENU_IDLE_CLS, PILL_MENU_OPTION_CLS, PILL_MENU_TRIGGER_CLS, POPUP_SCROLL_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";

const SCROLL_OPTION_COUNT = 8;

interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  active: boolean;
  onChange: (value: T) => void;
}

export default function FilterSelectMenu<T extends string>({ label, value, options, active, onChange }: Props<T>) {
  return (
    <MenuRoot>
      <MenuTrigger
        aria-label={label}
        className={cn(active ? PILL_ACTIVE_CLS : PILL_MENU_IDLE_CLS, PILL_MENU_TRIGGER_CLS)}
      >
        <span className="min-w-0 truncate">{options.find((option) => option.value === value)?.label}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </MenuTrigger>
      <MenuPopup
        align="start"
        className={cn("min-w-(--anchor-width)", options.length > SCROLL_OPTION_COUNT && cn("max-h-72", POPUP_SCROLL_CLS))}
        title={label}
      >
        <MenuRadioGroup value={value} onValueChange={onChange} aria-label={label}>
          {options.map((option) => (
            <MenuRadioItem key={option.value} value={option.value} className={PILL_MENU_OPTION_CLS}>
              <span>{option.label}</span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </MenuRoot>
  );
}
