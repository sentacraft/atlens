"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { FAB_REVEAL_SCROLL_Y, Z } from "@/config/ui";
import { cn } from "@/lib/utils";
import type { Lens } from "@/lib/types";
import { LensShareButton } from "@/components/share/LensShareButton";
import RevisitPrompt from "@/components/support/RevisitPrompt";

const CornerDockContext = createContext<HTMLDivElement | null>(null);

export interface FloatingShareConfig {
  lenses: Lens[];
  presetTitle?: string;
  presetSubtitle?: string;
}

const FAB_REVEAL_CLS =
  "opacity-0 scale-[0.8] pointer-events-none transition-[opacity,scale,background-color] duration-200 ease-out motion-reduce:transition-none data-[visible=true]:opacity-100 data-[visible=true]:scale-100 data-[visible=true]:pointer-events-auto";

export function CornerDockProvider({ children }: { children: ReactNode }) {
  const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null);

  return (
    <CornerDockContext value={actionsHost}>
      {children}
      {/* Single bottom-right dock inside the page's isolate root and before IrisPanel, so Iris
          paints above it in fullscreen while all corner overlays stack in flex order without overlap. */}
      <div
        data-testid="corner-dock"
        className={cn(
          "pointer-events-none fixed inset-x-3 flex flex-col items-end gap-3 in-data-keyboard:hidden",
          "bottom-[calc(max(var(--page-bottom-inset),var(--tab-bar-height)+var(--compare-bar-height))+0.75rem)]",
          "sm:inset-x-auto sm:right-[calc(var(--iris-panel-width,0px)+1.5rem)]",
          "sm:bottom-[calc(max(var(--page-bottom-inset),var(--tab-bar-height)+var(--compare-bar-height))+1.5rem)]",
          "transition-[right,bottom] duration-300 ease-out motion-reduce:transition-none",
          Z.fixed,
        )}
      >
        <div
          ref={setActionsHost}
          className="pointer-events-none flex flex-col items-end gap-2 empty:hidden max-sm:mr-3"
        />
        <RevisitPrompt />
      </div>
    </CornerDockContext>
  );
}

export function PageFloatingActions({ share }: { share?: FloatingShareConfig }) {
  const host = useContext(CornerDockContext);
  const tc = useTranslations("Common");
  const [show, setShow] = useState(false);

  useEffect(() => {
    const update = () => setShow(window.scrollY > FAB_REVEAL_SCROLL_Y);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!host) {
    return null;
  }

  const hasShare = Boolean(share && share.lenses.length > 0);

  // Always mounted inside the dock so CSS can transition both directions.
  return createPortal(
    <>
      <button
        type="button"
        data-visible={show}
        aria-hidden={!show}
        tabIndex={show ? 0 : -1}
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className={cn(
          "flex size-12 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 shadow-lg hover:bg-zinc-50",
          FAB_REVEAL_CLS,
        )}
        aria-label={tc("backToTop")}
      >
        <ChevronUp size={20} />
      </button>
      {hasShare && share ? (
        <div
          data-visible={show}
          aria-hidden={!show}
          inert={!show}
          className={FAB_REVEAL_CLS}
          data-testid="share-fab"
        >
          <LensShareButton
            lenses={share.lenses}
            trigger="fab"
            presetTitle={share.presetTitle}
            presetSubtitle={share.presetSubtitle}
          />
        </div>
      ) : null}
    </>,
    host,
  );
}
