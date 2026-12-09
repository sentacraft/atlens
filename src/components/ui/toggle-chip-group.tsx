import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PILL_ACTIVE_CLS, PILL_ALL_ACTIVE_CLS, PILL_CLS } from "@/config/ui-tokens";

export interface ToggleChipOption<K extends string> {
  key: K;
  label: string;
  /** Small secondary text after the label. */
  hint?: string;
  /** In "multiple", swapped for a check mark when selected; without one, the check slides in. */
  icon?: LucideIcon;
  disabled?: boolean;
}

type ToggleChipGroupProps<K extends string> = {
  options: ToggleChipOption<K>[];
  allOption?: { label: string; selected: boolean; onSelect: () => void };
  children?: ReactNode;
} & (
  | { selection: "multiple"; selectedKeys: readonly K[]; onToggle: (key: K) => void }
  | { selection: "single"; selectedKey: K | null; onSelect: (key: K | null) => void }
);

/**
 * Pills that pick from `options`. "multiple": each pill toggles on and off and shows a check when
 * selected. "single": one pill is active, pressing another moves it, pressing the active one
 * clears it to null. `allOption` adds a leading pill that clears the selection.
 */
export default function ToggleChipGroup<K extends string>(props: ToggleChipGroupProps<K>) {
  const { options, allOption, children } = props;
  const isSelected = (key: K) =>
    props.selection === "multiple" ? props.selectedKeys.includes(key) : props.selectedKey === key;
  const press = (key: K, selected: boolean) => {
    if (props.selection === "multiple") {
      props.onToggle(key);
    } else {
      props.onSelect(selected ? null : key);
    }
  };
  const single = props.selection === "single";
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {allOption && (
        <button
          type="button"
          className={cn(allOption.selected ? PILL_ALL_ACTIVE_CLS : PILL_CLS, "shrink-0 justify-center whitespace-nowrap")}
          onClick={allOption.onSelect}
          aria-pressed={allOption.selected}
        >
          {allOption.label}
        </button>
      )}
      {options.map((option) => {
        const selected = isSelected(option.key);
        const Icon = option.icon;
        return (
          <button
            key={option.key}
            type="button"
            className={cn(
              selected ? PILL_ACTIVE_CLS : PILL_CLS,
              "relative shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40",
            )}
            onClick={() => press(option.key, selected)}
            aria-pressed={selected}
            disabled={option.disabled}
          >
            {single ? (
              <span className="inline-flex items-center gap-1.5">
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <Label option={option} selected={selected} />
              </span>
            ) : Icon ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="relative inline-flex h-3.5 w-3.5 shrink-0">
                  <Icon
                    className={cn(
                      "absolute inset-0 h-3.5 w-3.5 transition-all duration-200",
                      selected ? "scale-75 opacity-0" : "scale-100 opacity-100",
                    )}
                  />
                  <Check
                    className={cn(
                      "absolute inset-0 h-3.5 w-3.5 transition-all duration-200",
                      selected ? "scale-100 opacity-100" : "scale-75 opacity-0",
                    )}
                  />
                </span>
                <Label option={option} selected={selected} />
              </span>
            ) : (
              <>
                <Check
                  className={cn(
                    "pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 transition-all duration-200",
                    selected ? "scale-100 opacity-100" : "scale-75 opacity-0",
                  )}
                />
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 transition-transform duration-200",
                    selected && "translate-x-2",
                  )}
                >
                  <Label option={option} selected={selected} />
                </span>
              </>
            )}
          </button>
        );
      })}
      {children}
    </div>
  );
}

function Label<K extends string>({ option, selected }: { option: ToggleChipOption<K>; selected: boolean }) {
  return (
    <>
      <span>{option.label}</span>
      {option.hint && (
        <span
          className={cn(
            "text-[11px] font-normal tabular-nums",
            selected ? "text-zinc-300" : "text-zinc-500",
          )}
        >
          {option.hint}
        </span>
      )}
    </>
  );
}
