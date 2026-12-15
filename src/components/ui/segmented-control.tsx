"use client";

import { useId } from "react";
import { MotionConfig, motion } from "motion/react";
import { spring } from "@/lib/animation";
import { cn } from "@/lib/utils";

export type SegmentedLabel = { default: string; mobile?: string };
export type SegmentedOption<T> = { value: T; label: SegmentedLabel };

/**
 * - fill: full width on phones, as wide as its options from `sm` up.
 * - paired: shares a phone-width row with another control.
 * - wrap: options wrap onto more lines when they don't fit.
 * - equal: like fill, but every option as wide as the widest and at least 5rem, so stacked
 *   controls line up.
 * - stretch: full width with equal-width options at every viewport, e.g. inside popovers and drawers.
 */
export type SegmentedLayout = "fill" | "paired" | "wrap" | "equal" | "stretch";

interface SegmentedControlProps<T> {
  ariaLabel: string;
  options: SegmentedOption<T>[];
  /** Undefined leaves every option unchecked. */
  value: T | undefined;
  onChange: (value: T) => void;
  layout: SegmentedLayout;
  disabled?: boolean;
}

export default function SegmentedControl<T>({
  ariaLabel,
  options,
  value,
  onChange,
  layout,
  disabled,
}: SegmentedControlProps<T>) {
  const groupId = useId();

  return (
    <MotionConfig reducedMotion="user">
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className={cn(
          "rounded-xl bg-zinc-100 p-1",
          layout === "paired" && "flex min-w-0 flex-1 sm:inline-flex sm:w-fit sm:flex-none",
          layout === "fill" && "w-full sm:w-fit flex sm:inline-flex",
          layout === "wrap" && "w-full sm:w-fit flex flex-wrap",
          layout === "equal" && "flex w-full sm:inline-grid sm:w-fit sm:grid-flow-col sm:auto-cols-[minmax(5rem,1fr)]",
          layout === "stretch" && "grid w-full grid-flow-col auto-cols-fr",
        )}
      >
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.label.default}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              className={cn(
                "relative h-8 rounded-lg text-[12px] font-medium transition-[color,transform] duration-150 sm:h-7 active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-60",
                layout === "paired"
                  ? "flex-1 px-2.5 sm:flex-none sm:px-4"
                  : layout === "stretch"
                    ? "px-3"
                    : layout === "wrap"
                      ? "flex-auto whitespace-nowrap px-3 sm:flex-none sm:px-4"
                      : "flex-1 px-4 sm:flex-none",
                selected ? "text-zinc-900" : "text-zinc-600 hover:text-zinc-900",
              )}
              onClick={() => onChange(option.value)}
            >
              {selected ? (
                <motion.span
                  layoutId={`segmented-pill-${groupId}`}
                  transition={spring.snappy}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm"
                />
              ) : null}
              <span className="relative z-10">
                {option.label.mobile ? (
                  <>
                    <span className="sm:hidden">{option.label.mobile}</span>
                    <span className="hidden sm:inline">{option.label.default}</span>
                  </>
                ) : (
                  option.label.default
                )}
              </span>
            </button>
          );
        })}
      </div>
    </MotionConfig>
  );
}
