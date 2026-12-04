// @vitest-environment jsdom

import { createRef } from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HorizontalScrollRail } from "../horizontal-scroll-rail";

vi.mock("@/hooks/useScrollAffordance", () => ({
  useScrollAffordance: () => ({ canScrollLeft: false, canScrollRight: true }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderRail({ scrollWidth = 600, clientWidth = 300, onClick = vi.fn() } = {}) {
  const scrollRef = createRef<HTMLDivElement>();
  const { container } = render(
    <HorizontalScrollRail scrollRef={scrollRef} fadeBg="from-white">
      <button type="button" onClick={onClick}>
        Item
      </button>
    </HorizontalScrollRail>,
  );
  const scroller = scrollRef.current!;
  Object.defineProperty(scroller, "scrollWidth", { value: scrollWidth, configurable: true });
  Object.defineProperty(scroller, "clientWidth", { value: clientWidth, configurable: true });
  scroller.scrollLeft = 100;
  return { scroller, item: within(container).getByRole("button", { name: "Item" }), onClick };
}

function pointerEvent(type: string, init: Record<string, unknown>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, init);
  return event;
}

describe("HorizontalScrollRail", () => {
  it("does not intercept vertical wheel scrolling", () => {
    const { scroller } = renderRail();
    const wheel = new WheelEvent("wheel", { deltaY: 120, deltaX: 0, bubbles: true, cancelable: true });
    scroller.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expect(scroller.scrollLeft).toBe(100);
  });

  it("scrolls horizontally on left mouse drag and suppresses only the trailing click", () => {
    vi.useFakeTimers();
    const { scroller, item, onClick } = renderRail();

    item.dispatchEvent(pointerEvent("pointerdown", { pointerType: "mouse", button: 0, pointerId: 1, clientX: 200 }));
    item.dispatchEvent(pointerEvent("pointermove", { pointerType: "mouse", button: 1, pointerId: 1, clientX: 140 }));
    expect(scroller.scrollLeft).toBe(160);

    item.dispatchEvent(pointerEvent("pointerup", { pointerType: "mouse", button: 0, pointerId: 1, clientX: 140 }));
    fireEvent.click(item);
    expect(onClick).not.toHaveBeenCalled();

    vi.runAllTimers();
    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ignores touch pointers, non-left buttons, and non-overflowing rails", () => {
    const { scroller, item, onClick } = renderRail();

    item.dispatchEvent(pointerEvent("pointerdown", { pointerType: "touch", button: 0, pointerId: 2, clientX: 200 }));
    item.dispatchEvent(pointerEvent("pointermove", { pointerType: "touch", button: 0, pointerId: 2, clientX: 100 }));
    item.dispatchEvent(pointerEvent("pointerup", { pointerType: "touch", button: 0, pointerId: 2, clientX: 100 }));
    expect(scroller.scrollLeft).toBe(100);

    item.dispatchEvent(pointerEvent("pointerdown", { pointerType: "mouse", button: 2, pointerId: 3, clientX: 200 }));
    item.dispatchEvent(pointerEvent("pointermove", { pointerType: "mouse", button: 2, pointerId: 3, clientX: 100 }));
    item.dispatchEvent(pointerEvent("pointerup", { pointerType: "mouse", button: 2, pointerId: 3, clientX: 100 }));
    expect(scroller.scrollLeft).toBe(100);

    const staticRail = renderRail({ scrollWidth: 300, clientWidth: 300 });
    staticRail.item.dispatchEvent(pointerEvent("pointerdown", { pointerType: "mouse", button: 0, pointerId: 4, clientX: 200 }));
    staticRail.item.dispatchEvent(pointerEvent("pointermove", { pointerType: "mouse", button: 1, pointerId: 4, clientX: 100 }));
    staticRail.item.dispatchEvent(pointerEvent("pointerup", { pointerType: "mouse", button: 0, pointerId: 4, clientX: 100 }));
    expect(staticRail.scroller.scrollLeft).toBe(100);

    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("prevents native HTML drag inside overflowing rails", () => {
    const { item } = renderRail();
    const drag = new Event("dragstart", { bubbles: true, cancelable: true });
    item.dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(true);
  });
});
