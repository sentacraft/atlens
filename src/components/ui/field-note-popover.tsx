"use client";

import { Popover } from "@base-ui/react/popover";
import { Info, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { BOOL_DOT_CLS } from "@/components/ui/bool-cell";
import type { SpecLabelLegendItem } from "@/lib/lens/spec-groups";
import { cn } from "@/lib/utils";

type LegendNote = { items: SpecLabelLegendItem[] };

function isLegendNote(note: ReactNode | LegendNote): note is LegendNote {
  return typeof note === "object" && note !== null && "items" in note && Array.isArray(note.items);
}

interface Props {
  note: ReactNode | LegendNote;
  variant?: "info" | "warning";
}

export function FieldNotePopover({ note, variant = "info" }: Props) {
  const t = useTranslations("Common");
  const isLegend = isLegendNote(note);

  return (
    <Popover.Root>
      <Popover.Trigger
        className={
          variant === "warning"
            ? "inline-flex shrink-0 items-center justify-center rounded-full text-amber-500 outline-none transition-colors hover:text-amber-600 focus-visible:ring-2 focus-visible:ring-amber-400"
            : "inline-flex shrink-0 items-center justify-center rounded-full text-zinc-400 outline-none transition-colors hover:text-zinc-600 focus-visible:ring-2 focus-visible:ring-zinc-400"
        }
        aria-label={t("additionalInfo")}
      >
        {variant === "warning" ? <TriangleAlert className="size-3.5" /> : <Info className="size-3.5" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="center" sideOffset={6}>
          <Popover.Popup
            className={cn(
              "origin-(--transform-origin) rounded-lg border border-zinc-200 bg-white text-xs leading-relaxed text-zinc-700 shadow-lg duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              isLegend ? "w-max max-w-[min(26rem,calc(100vw-1.5rem))] px-3.5 py-3" : "max-w-64 px-3 py-2",
            )}
          >
            {isLegendNote(note) ? (
              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-2.5 gap-y-2 text-left">
                {note.items.map((item) => (
                  <div key={item.dot} className="contents">
                    <dt className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-zinc-900">
                      <span className={cn("inline-block size-2 shrink-0 -translate-y-px rounded-full", BOOL_DOT_CLS[item.dot])} />
                      {item.label}
                    </dt>
                    <dd className="text-zinc-600">{item.description}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              note
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
