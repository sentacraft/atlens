"use client";

import { useEffect, useState, type DependencyList, type RefObject } from "react";

// `deps` signals content changes a ResizeObserver on the container would miss.
export function useScrollAffordance(
  target: HTMLElement | RefObject<HTMLElement | null> | null,
  deps: DependencyList = [],
) {
  const [state, setState] = useState({
    canScrollUp: false,
    canScrollDown: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  useEffect(() => {
    const el = target && "current" in target ? target.current : target;
    if (!el) {
      return;
    }
    const update = () => {
      const next = {
        canScrollUp: el.scrollTop > 4,
        canScrollDown: el.scrollTop < el.scrollHeight - el.clientHeight - 4,
        canScrollLeft: el.scrollLeft > 4,
        canScrollRight: el.scrollLeft < el.scrollWidth - el.clientWidth - 4,
      };
      // A fresh object on every streamed message piles into "Maximum update depth exceeded".
      setState((prev) =>
        prev.canScrollUp === next.canScrollUp &&
        prev.canScrollDown === next.canScrollDown &&
        prev.canScrollLeft === next.canScrollLeft &&
        prev.canScrollRight === next.canScrollRight
          ? prev
          : next,
      );
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // Content that grows inside a fixed-size container (a tab switch, an image loading) resizes
    // its children, not the container.
    for (const child of el.children) {
      ro.observe(child);
    }
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, ...deps]);

  return state;
}
