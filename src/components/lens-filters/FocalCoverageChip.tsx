"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Drawer } from "@base-ui/react/drawer";
import { Popover } from "@base-ui/react/popover";
import { ChevronDown, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { ACTION_PRIMARY_CLS, MENU_POPUP_CLS, PILL_ACTIVE_CLS, PILL_CUSTOM_ENTRY_CLS } from "@/config/ui-tokens";
import { MenuDrawerSheet } from "@/components/ui/menu";
import { useBreakpoint } from "@/hooks/useViewport";
import { convertFocalLength, type CustomFocalFilter, type FocalReference } from "@/lib/lens/lens";
import type { Mount } from "@/lib/types";
import { cn, parsePositiveDecimal } from "@/lib/utils";

interface Props {
  value: CustomFocalFilter | null;
  mount: Mount;
  onChange: (value: CustomFocalFilter | null) => void;
}

function roundMm(mm: number): number {
  return Number(mm.toFixed(1));
}

function draftFromValue(mm: number): string {
  return String(Number(mm.toPrecision(12)));
}

export default function FocalCoverageChip({ value, mount, onChange }: Props) {
  const t = useTranslations("LensList");
  const isDesktop = useBreakpoint("sm");
  const inputRef = useRef<HTMLInputElement>(null);
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [draftValue, setDraftValue] = useState("");
  const [draftRef, setDraftRef] = useState<FocalReference>("equivalent");
  const [invalid, setInvalid] = useState(false);

  const applied = value !== null && value.value !== null ? { mm: value.value, reference: value.reference } : null;

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraftValue(applied ? draftFromValue(applied.mm) : "");
      setDraftRef(applied ? applied.reference : "equivalent");
      setInvalid(false);
    }
    setOpen(next);
  }

  function apply() {
    const trimmed = draftValue.trim();
    if (!trimmed) {
      if (value !== null) {
        onChange(null);
      }
      setOpen(false);
      return;
    }
    const next = parsePositiveDecimal(trimmed);
    if (next === null) {
      setInvalid(true);
      return;
    }
    onChange({ value: next, reference: draftRef });
    setOpen(false);
  }

  function clear() {
    onChange(null);
    setOpen(false);
  }

  function selectReference(next: FocalReference) {
    if (next === draftRef) {
      return;
    }
    const parsed = parsePositiveDecimal(draftValue.trim());
    if (parsed !== null) {
      setDraftValue(String(roundMm(convertFocalLength(parsed, draftRef, next, mount))));
    }
    setDraftRef(next);
  }

  const references: { value: FocalReference; label: string }[] = [
    { value: "equivalent", label: isDesktop ? t("focalEquivalentShort") : t("focalEquivalent") },
    { value: "actual", label: isDesktop ? t("focalActualShort") : t("focalActual") },
  ];

  const triggerContent: ReactNode = applied ? (
    <>
      {t("focalChipActive", {
        mm: roundMm(applied.mm),
        reference: applied.reference === "equivalent" ? t("focalEquivalentShort") : t("focalActualShort"),
      })}
      <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
    </>
  ) : (
    <>
      <Plus className="size-3 shrink-0" aria-hidden="true" />
      {t("focalCustom")}
    </>
  );
  const triggerClassName = applied
    ? cn(PILL_ACTIVE_CLS, "shrink-0 gap-2 outline-none focus-visible:ring-2 focus-visible:ring-zinc-400")
    : PILL_CUSTOM_ENTRY_CLS;
  const triggerLabel = applied ? undefined : t("focalCover");

  const editor = (
    <div className={cn("flex flex-col", isDesktop ? "gap-3" : "gap-3.5")}>
      <div className={cn("flex", isDesktop ? "items-center gap-2" : "flex-col gap-3.5")}>
        <label
          className={cn(
            "flex min-w-0 flex-1 items-center justify-between gap-2 border bg-white transition-colors",
            isDesktop ? "h-9 rounded-[10px] px-2.5" : "h-11 rounded-xl px-3.5",
            invalid ? "border-red-600" : "border-zinc-200 focus-within:border-zinc-900",
          )}
        >
          <input
            ref={inputRef}
            aria-label={t("focalInput")}
            aria-invalid={invalid || undefined}
            aria-describedby={noteId}
            title={invalid ? t("positiveNumber") : undefined}
            inputMode="decimal"
            value={draftValue}
            placeholder={t("focalPlaceholder")}
            className="min-w-0 flex-1 bg-transparent text-base font-semibold text-zinc-900 tabular-nums outline-none placeholder:font-normal placeholder:text-zinc-400 sm:text-sm"
            onChange={(event) => {
              setDraftValue(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                apply();
              }
            }}
          />
          <span aria-hidden="true" className="shrink-0 text-sm text-zinc-500 sm:text-xs">mm</span>
        </label>
        <div
          role="radiogroup"
          aria-label={t("focalReference")}
          className={cn(
            "bg-zinc-100 p-[3px]",
            isDesktop ? "inline-flex h-9 shrink-0 items-center gap-0.5 rounded-[10px]" : "grid h-10 grid-cols-2 gap-[3px] rounded-xl",
          )}
        >
          {references.map((reference) => {
            const checked = draftRef === reference.value;
            return (
              <button
                key={reference.value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => selectReference(reference.value)}
                className={cn(
                  "inline-flex items-center justify-center font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-zinc-400",
                  isDesktop ? "h-[30px] rounded-[7px] px-2.5 text-xs" : "rounded-[9px] text-[13px]",
                  checked ? "bg-zinc-900 text-white" : "text-zinc-600 hover:text-zinc-900",
                )}
              >
                {reference.label}
              </button>
            );
          })}
        </div>
      </div>
      <p
        id={noteId}
        className={cn("text-zinc-500", isDesktop ? "border-t border-zinc-100 pt-2.5 text-[11px] leading-normal" : "text-xs leading-relaxed")}
      >
        {t("focalTolerance")}
      </p>
    </div>
  );

  const clearButton = applied ? (
    <button
      type="button"
      onClick={clear}
      className={cn(
        "font-medium transition-colors",
        isDesktop
          ? "text-xs text-zinc-500 hover:text-zinc-900"
          : "inline-flex h-[42px] items-center justify-center rounded-full border border-zinc-200 bg-white px-[18px] text-sm text-zinc-700 hover:bg-zinc-50",
      )}
    >
      {t("focalClear")}
    </button>
  ) : null;
  const applyButton = (
    <button
      type="button"
      onClick={apply}
      className={cn(
        ACTION_PRIMARY_CLS,
        "inline-flex items-center justify-center rounded-full font-medium",
        isDesktop ? "ml-auto h-[30px] px-3.5 text-xs" : "h-[42px] flex-1 text-sm",
      )}
    >
      {t("focalApply")}
    </button>
  );

  if (isDesktop) {
    return (
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger type="button" aria-label={triggerLabel} className={triggerClassName}>
          {triggerContent}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="bottom" align="start" sideOffset={8} collisionPadding={12}>
            <Popover.Popup
              aria-label={t("focalCover")}
              initialFocus={inputRef}
              className={cn(MENU_POPUP_CLS, "w-74 max-w-[calc(100vw-24px)] rounded-[14px] outline-none")}
            >
              <div className="p-3.5">{editor}</div>
              <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50 px-3.5 py-2.5">
                {clearButton}
                {applyButton}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={handleOpenChange} swipeDirection="down">
      <Drawer.Trigger type="button" aria-label={triggerLabel} className={triggerClassName}>
        {triggerContent}
      </Drawer.Trigger>
      <MenuDrawerSheet label={t("focalCover")} title={t("focalCover")}>
        <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-5 pt-4 pb-3">
          {editor}
          <div className="flex items-center gap-2.5 pt-1">
            {clearButton}
            {applyButton}
          </div>
        </div>
      </MenuDrawerSheet>
    </Drawer.Root>
  );
}
