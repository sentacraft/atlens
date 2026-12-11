"use client";

import { useEffect, useState } from "react";
import { Z, FAB_REVEAL_SCROLL_Y } from "@/config/ui";
import { LensShareButton } from "@/components/share/LensShareButton";
import type { Lens } from "@/lib/types";

interface Props {
  lenses: Lens[];
  presetTitle?: string;
  presetSubtitle?: string;
}

export default function ShareFAB({ lenses, presetTitle, presetSubtitle }: Props) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > FAB_REVEAL_SCROLL_Y);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (lenses.length === 0) {
    return null;
  }

  // Always mounted so CSS can transition both directions.
  return (
    <div
      data-visible={show}
      aria-hidden={!show}
      inert={!show}
      style={{ bottom: `calc(1.5rem + var(--compare-bar-height, 0px) + var(--tab-bar-height))` }}
      className={`fixed right-6 ${Z.fixed} opacity-0 scale-[0.8] pointer-events-none transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none data-[visible=true]:opacity-100 data-[visible=true]:scale-100 data-[visible=true]:pointer-events-auto`}
      data-testid="share-fab"
    >
      <LensShareButton
        lenses={lenses}
        trigger="fab"
        presetTitle={presetTitle}
        presetSubtitle={presetSubtitle}
      />
    </div>
  );
}
