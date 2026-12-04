"use client";

import { useEffect, useRef, useState, type DependencyList, type DragEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { useScrollAffordance } from "@/hooks/useScrollAffordance";

const DRAG_THRESHOLD_PX = 4;

interface DragState {
  pointerId: number;
  startX: number;
  startScrollLeft: number;
  dragging: boolean;
}

interface HorizontalScrollRailProps {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  wrapperStyle?: React.CSSProperties;
  fadeBg: string;
  scrollRef?: RefObject<HTMLDivElement | null>;
  deps?: DependencyList;
  renderOverlay?: (state: {
    canScrollLeft: boolean;
    canScrollRight: boolean;
  }) => React.ReactNode;
}

export function HorizontalScrollRail({
  children,
  className,
  wrapperClassName,
  wrapperStyle,
  fadeBg,
  scrollRef,
  deps,
  renderOverlay,
}: HorizontalScrollRailProps) {
  const internalRef = useRef<HTMLDivElement>(null);
  const ref = scrollRef ?? internalRef;
  const { canScrollLeft, canScrollRight } = useScrollAffordance(ref, deps);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const suppressResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (suppressResetRef.current !== null) {
        clearTimeout(suppressResetRef.current);
      }
    };
  }, []);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0 || el.scrollWidth <= el.clientWidth) {
      return;
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      dragging: false,
    };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    const drag = dragRef.current;
    if (!el || !drag || e.pointerId !== drag.pointerId) {
      return;
    }
    const dx = e.clientX - drag.startX;
    if (!drag.dragging) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) {
        return;
      }
      drag.dragging = true;
      setIsDragging(true);
      try {
        el.setPointerCapture?.(e.pointerId);
      } catch {
      }
    }
    el.scrollLeft = drag.startScrollLeft - dx;
  }

  function finishDrag(e: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) {
      return;
    }
    dragRef.current = null;
    if (!drag.dragging) {
      return;
    }
    try {
      if (el?.hasPointerCapture?.(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    } catch {
    }
    setIsDragging(false);
    suppressClickRef.current = true;
    if (suppressResetRef.current !== null) {
      clearTimeout(suppressResetRef.current);
    }
    suppressResetRef.current = setTimeout(() => {
      suppressClickRef.current = false;
      suppressResetRef.current = null;
    }, 0);
  }

  function onClickCapture(e: MouseEvent<HTMLDivElement>) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onDragStart(e: DragEvent<HTMLDivElement>) {
    const el = ref.current;
    if (el && el.scrollWidth > el.clientWidth) {
      // Native link/image drag would cancel pointer drag on child anchors and thumbnails.
      e.preventDefault();
    }
  }

  return (
    <div className={cn("relative", wrapperClassName)} style={wrapperStyle}>
      <div
        ref={ref}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={onClickCapture}
        onDragStart={onDragStart}
        className={cn(
          "isolate flex overflow-x-auto overflow-y-clip overscroll-x-contain [scrollbar-width:none] [-webkit-overflow-scrolling:touch] [&::-webkit-scrollbar]:hidden",
          (canScrollLeft || canScrollRight) && !isDragging && "cursor-grab",
          isDragging && "cursor-grabbing select-none snap-none [&_*]:cursor-grabbing",
          className,
        )}
      >
        {children}
      </div>
      {canScrollLeft && (
        <div
          className={cn(
            "absolute left-0 top-0 bottom-0 w-12 pointer-events-none bg-gradient-to-r",
            fadeBg,
          )}
        />
      )}
      {canScrollRight && (
        <div
          className={cn(
            "absolute right-0 top-0 bottom-0 w-12 pointer-events-none bg-gradient-to-l",
            fadeBg,
          )}
        />
      )}
      {renderOverlay?.({ canScrollLeft, canScrollRight })}
    </div>
  );
}
