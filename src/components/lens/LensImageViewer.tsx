"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchContentRef } from "react-zoom-pan-pinch";
import GalleryThumbnails, { type GalleryImage } from "./GalleryThumbnails";
import { Dialog, DialogBackdrop, DialogClose, DialogPortal, DialogRawPopup, DialogTitle } from "@/components/ui/dialog";
import { ICON_CLOSE_BTN_CLS, IMAGE_CONTROL_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";

export type GalleryLabels = {
  images: string[];
  open: string;
  close: string;
  previous: string;
  next: string;
  loading: string;
  error: string;
};

type Props = {
  images: GalleryImage[];
  initialIndex: number;
  title: string;
  labels: Omit<GalleryLabels, "images" | "open">;
  trigger: RefObject<HTMLButtonElement | null>;
  onChange?: (index: number) => void;
  onClose: () => void;
  onReady?: () => void;
};

const ZOOMED_SCALE = 1.01;
const SIDE_ARROW_CLS = "absolute top-1/2 z-10 hidden -translate-y-1/2 sm:inline-flex";

export default function LensImageViewer({ images, initialIndex, title, labels, trigger, onChange, onClose, onReady }: Props) {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [touch, setTouch] = useState(false);
  const zoom = useRef<ReactZoomPanPinchContentRef>(null);
  const zoomedRef = useRef(false);
  const press = useRef<{ x: number; y: number; mouse: boolean } | null>(null);
  const multiple = images.length > 1;
  const image = images[index];
  const caption = image.caption;
  const hasCaption = Boolean(caption?.badge || caption?.primary || caption?.note);

  const emblaOptions = useMemo<Parameters<typeof useEmblaCarousel>[0]>(() => ({
    align: "start",
    loop: false,
    startIndex: initialIndex,
    watchDrag: multiple
      ? (_api, event) => {
          if (zoomedRef.current) {return false;}
          if ("touches" in event && event.touches.length > 1) {return false;}
          return true;
        }
      : false,
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  }), [initialIndex, multiple]);
  const [emblaRef, emblaApi] = useEmblaCarousel(emblaOptions);

  const syncSelection = useEffectEvent((next: number) => {
    if (next === index) {return;}
    zoomedRef.current = false;
    setIndex(next);
    setZoomed(false);
    setFailed(false);
    onChange?.(next);
  });

  useEffect(() => {
    if (!emblaApi) {return;}
    const onSelect = () => syncSelection(emblaApi.selectedScrollSnap());
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi]);

  function goTo(next: number) {
    if (next === index || next < 0 || next >= images.length) {return;}
    zoomedRef.current = false;
    setZoomed(false);
    setFailed(false);
    if (emblaApi) {
      emblaApi.scrollTo(next);
    } else {
      setIndex(next);
      onChange?.(next);
    }
  }

  const ready = useEffectEvent(() => onReady?.());
  useEffect(() => {ready();}, []);

  // Capture phase: Base UI's popup stops arrow keys from bubbling, and focus can fall to <body>
  // when the focused arrow becomes disabled.
  const onArrowKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {return;}
    if (event.key === "ArrowLeft") {goTo(index - 1);}
    if (event.key === "ArrowRight") {goTo(index + 1);}
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onArrowKey(event);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);

  function startPress(event: PointerEvent) {
    const isMouse = event.pointerType === "mouse";
    press.current = { x: event.clientX, y: event.clientY, mouse: isMouse };
    setTouch(event.pointerType === "touch");
  }

  function toggleZoom(event: MouseEvent) {
    const start = press.current;
    press.current = null;
    const api = zoom.current;
    if (!api || !start?.mouse || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) {return;}
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200;
    if (api.instance.state.scale > ZOOMED_SCALE) {
      void api.resetTransform(duration);
    } else {
      void api.zoomToPoint(2, event.clientX, event.clientY, duration);
    }
  }

  return (
    <Dialog open responsive={false} dismissOnOutsidePress onOpenChange={(open) => {if (!open) {onClose();}}}>
      <DialogPortal>
        {/* Inside the phone Iris sheet this dialog is nested, and Base UI then drops its backdrop. */}
        <DialogBackdrop forceRender />
        <DialogRawPopup
          finalFocus={trigger}
          data-zoomed={zoomed ? "true" : "false"}
          className={cn(
            "fixed left-1/2 top-1/2 flex h-[min(668px,calc(100dvh-48px))] w-[min(748px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none",
            "duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 motion-reduce:animate-none",
            "max-sm:inset-0 max-sm:h-dvh max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:pt-[var(--safe-inset-top)] max-sm:pb-[var(--safe-inset-bottom)] max-sm:shadow-none",
          )}
        >
          <div data-slot="gallery-header" className="flex shrink-0 items-center justify-between gap-4 border-b border-zinc-100 px-5 py-2.5 max-sm:px-4 max-sm:py-2">
            <DialogTitle className="min-w-0 truncate text-sm font-medium tracking-normal text-zinc-900 max-sm:text-xs">{title}</DialogTitle>
            <DialogClose aria-label={labels.close} className={cn(ICON_CLOSE_BTN_CLS, "size-11 shrink-0 cursor-pointer")}><X className="size-5" /></DialogClose>
          </div>

          <div
            data-slot="gallery-stage"
            onPointerDown={startPress}
            className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-clip"
          >
            <div ref={multiple ? emblaRef : undefined} data-slot="gallery-track" className="h-full w-full overflow-clip">
              <div className="flex h-full">
                {images.map((item, i) => (
                  <div
                    key={`${i}-${item.src}`}
                    data-slot="gallery-slide"
                    aria-hidden={i !== index}
                    className={cn(
                      "flex h-full min-w-0 shrink-0 basis-full items-center justify-center py-3 max-sm:px-4",
                      multiple ? "px-14" : "px-6",
                    )}
                  >
                    {i === index ? (
                      <TransformWrapper
                        key={item.src}
                        ref={zoom}
                        minScale={1}
                        maxScale={4}
                        centerOnInit
                        centerZoomedOut
                        limitToBounds
                        // Disable mouse left-click panning on touch so compatibility mousedown does not cancel double-tap reset.
                        panning={{ disabled: !zoomed, allowLeftClickPan: !touch }}
                        // The library multiplies this by the wheel delta: 0.2 per 100px notch.
                        wheel={{ step: 0.002 }}
                        pinch={{ disabled: false }}
                        // `step` is added to the scale, so 1 toggles 1x and 2x. Mouse zooms on single click instead.
                        doubleClick={{ disabled: !touch, mode: "toggle", step: 1 }}
                        onTransform={(_ref, state) => {
                          const nextZoomed = state.scale > ZOOMED_SCALE;
                          zoomedRef.current = nextZoomed;
                          setZoomed(nextZoomed);
                        }}
                      >
                        <TransformComponent
                          wrapperStyle={{ width: "100%", height: "100%" }}
                          contentStyle={{ width: "100%", height: "100%", flexWrap: "nowrap", alignItems: "center", justifyContent: "center" }}
                        >
                          {failed ? (
                            <p role="alert" className="max-w-sm text-center text-sm text-zinc-600">{labels.error}</p>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element -- the original asset, sized by the stage
                            <img
                              src={item.src}
                              alt={item.alt ?? title}
                              draggable={false}
                              style={{ filter: item.filter }}
                              onClick={toggleZoom}
                              onError={() => setFailed(true)}
                              // The library stylesheet sets `pointer-events: none` on images, which blocks click zoom.
                              className={cn("pointer-events-auto! max-h-full min-h-0 max-w-full min-w-0 select-none object-contain", zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
                            />
                          )}
                        </TransformComponent>
                      </TransformWrapper>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- sibling slide kept lightweight until active
                      <img
                        src={item.src}
                        alt={item.alt ?? title}
                        draggable={false}
                        style={{ filter: item.filter }}
                        className="max-h-full min-h-0 max-w-full min-w-0 select-none object-contain"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            {multiple && (
              <>
                <button type="button" data-slot="gallery-side-arrow" aria-label={labels.previous} disabled={index === 0} onClick={() => goTo(index - 1)} className={cn(IMAGE_CONTROL_CLS, SIDE_ARROW_CLS, "left-2")}><ChevronLeft className="size-4" /></button>
                <button type="button" data-slot="gallery-side-arrow" aria-label={labels.next} disabled={index === images.length - 1} onClick={() => goTo(index + 1)} className={cn(IMAGE_CONTROL_CLS, SIDE_ARROW_CLS, "right-2")}><ChevronRight className="size-4" /></button>
              </>
            )}
          </div>

          {(hasCaption || multiple) && (
            <div data-slot="gallery-footer" className="flex shrink-0 flex-col items-center">
              {hasCaption && (
                <div
                  data-slot="gallery-caption"
                  aria-live="polite"
                  className={cn(
                    "flex max-h-24 w-full flex-col items-center gap-1 overflow-y-auto overscroll-contain px-5 pt-2 text-center max-sm:px-4",
                    multiple ? "pb-3" : "pb-4",
                  )}
                >
                  {caption?.badge && !caption?.primary ? (
                    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                      <span className="inline-flex shrink-0 items-center rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] leading-4 font-medium text-zinc-700">
                        {caption.badge}
                      </span>
                      {caption.note && <p className="text-xs leading-4 text-zinc-500">{caption.note}</p>}
                    </div>
                  ) : (
                    <>
                      {(caption?.badge || caption?.primary) && (
                        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                          {caption.badge && (
                            <span className="inline-flex shrink-0 items-center rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] leading-4 font-medium text-zinc-700">
                              {caption.badge}
                            </span>
                          )}
                          {caption.primary && (
                            <p className="text-xs leading-4 font-medium text-zinc-800 tabular-nums">{caption.primary}</p>
                          )}
                        </div>
                      )}
                      {caption?.note && <p className="max-w-xl text-xs leading-relaxed text-zinc-500">{caption.note}</p>}
                    </>
                  )}
                </div>
              )}
              {multiple && (
                <div className="flex w-full flex-col items-center gap-1.5 border-t border-zinc-100 px-5 pt-3 pb-4 max-sm:px-4">
                  <div className="flex items-center justify-center gap-3">
                    <button type="button" aria-label={labels.previous} disabled={index === 0} onClick={() => goTo(index - 1)} className={cn(IMAGE_CONTROL_CLS, "sm:hidden")}><ChevronLeft className="size-4" /></button>
                    <span aria-live="polite" className="text-xs tabular-nums text-zinc-500">{index + 1} / {images.length}</span>
                    <button type="button" aria-label={labels.next} disabled={index === images.length - 1} onClick={() => goTo(index + 1)} className={cn(IMAGE_CONTROL_CLS, "sm:hidden")}><ChevronRight className="size-4" /></button>
                  </div>
                  <GalleryThumbnails images={images} index={index} onSelect={goTo} />
                </div>
              )}
            </div>
          )}
        </DialogRawPopup>
      </DialogPortal>
    </Dialog>
  );
}
