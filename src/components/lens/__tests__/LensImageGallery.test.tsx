// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LensImageGallery from "../LensImageGallery";
// Loads the lazy viewer chunk up front, so `findByRole` does not time out on the first import.
import "../LensImageViewer";

type MockApi = {
  selectedScrollSnap: () => number;
  scrollTo: (index: number, jump?: boolean) => void;
  on: (event: string, callback: (api: MockApi) => void) => void;
  off: (event: string, callback: (api: MockApi) => void) => void;
  emit: (event: string) => void;
};

const mocks = vi.hoisted(() => ({ instances: [] as MockApi[] }));

vi.mock("@/data/lens-images.generated", () => ({ LENS_IMAGE_HASHES: {} }));
vi.mock("@/data/public-assets.generated", () => ({
  PUBLIC_ASSET_URLS: {
    "lens-images/example/001": "/r2-assets/example/001.webp",
    "lens-images/example/003": "/r2-assets/example/003.webp",
  },
}));

vi.mock("embla-carousel-react", async () => {
  const { useCallback, useRef, useState } = await import("react");
  return {
    default: function useMockEmblaCarousel(options?: { startIndex?: number }) {
      const startIndex = useRef(options?.startIndex ?? 0);
      startIndex.current = options?.startIndex ?? 0;
      const [api, setApi] = useState<MockApi>();
      const ref = useCallback((node: HTMLElement | null) => {
        if (!node) {
          setApi(undefined);
          return;
        }
        let selected = startIndex.current;
        const last = node.querySelectorAll('[data-slot="gallery-slide"]').length - 1;
        const listeners = new Map<string, Set<(api: MockApi) => void>>();
        const instance: MockApi = {
          selectedScrollSnap: () => selected,
          scrollTo: vi.fn((index: number) => {
            const next = Math.max(0, Math.min(last, index));
            if (next === selected) {return;}
            selected = next;
            instance.emit("select");
          }),
          on: vi.fn((event, callback) => {
            if (!listeners.has(event)) {listeners.set(event, new Set());}
            listeners.get(event)!.add(callback);
          }),
          off: vi.fn((event, callback) => { listeners.get(event)?.delete(callback); }),
          emit: event => { listeners.get(event)?.forEach(callback => callback(instance)); },
        };
        mocks.instances.push(instance);
        setApi(instance);
      }, []);
      return [ref, api];
    },
  };
});

beforeEach(() => {
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1024);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

afterEach(() => {
  cleanup();
  mocks.instances.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const labels = {
  images: ["Main", "Image 2", "Image 3"],
  open: "Enlarge",
  close: "Close",
  previous: "Previous",
  next: "Next",
  loading: "Loading",
  error: "Image unavailable",
};

it("starts on the primary image and opens the selected supplemental image", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }, { id: "001", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  expect(within(trigger).getByRole("img").getAttribute("src")).toContain(encodeURIComponent("/lenses/example.webp"));
  fireEvent.click(screen.getAllByRole("button", { name: "Image 2" })[0]);
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  expect(trigger.getAttribute("aria-busy")).toBe("false");
  const source = () => within(dialog).getByRole("img", { name: "Example" }).getAttribute("src");
  const allDisabled = (name: string) => within(dialog).getAllByRole("button", { name }).every(button => (button as HTMLButtonElement).disabled);
  expect(source()).toContain("/r2-assets/example/003.webp");
  fireEvent.keyDown(document, { key: "ArrowRight" });
  expect(source()).toContain("/r2-assets/example/001.webp");
  expect(allDisabled(labels.next)).toBe(true);
  fireEvent.keyDown(within(dialog).getByRole("button", { name: labels.close }), { key: "ArrowLeft" });
  expect(source()).toContain("/r2-assets/example/003.webp");
  fireEvent.keyDown(document, { key: "ArrowLeft" });
  expect(allDisabled(labels.previous)).toBe(true);
  fireEvent.keyDown(document, { key: "ArrowRight" });
  fireEvent.keyDown(document, { key: "ArrowRight" });
  fireEvent.click(within(dialog).getByRole("button", { name: labels.close }));
  expect(within(trigger).getByRole("img").getAttribute("src")).toContain(encodeURIComponent("/r2-assets/example/001.webp"));
});

it("pages with the side arrows and disables them at the gallery boundaries", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  fireEvent.click(screen.getByRole("button", { name: labels.open }));
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  const [previous, next] = dialog.querySelectorAll<HTMLButtonElement>('[data-slot="gallery-side-arrow"]');
  expect(previous.getAttribute("aria-label")).toBe(labels.previous);
  expect(next.getAttribute("aria-label")).toBe(labels.next);
  expect(previous.disabled).toBe(true);
  expect(next.disabled).toBe(false);
  fireEvent.click(next);
  expect(next.disabled).toBe(true);
  expect(previous.disabled).toBe(false);
  expect(within(dialog).getByText("2 / 2")).toBeTruthy();
  fireEvent.click(previous);
  expect(previous.disabled).toBe(true);
  expect(within(dialog).getByText("1 / 2")).toBeTruthy();
});

it("zooms on a mouse click but not a drag, and shows the next slide unzoomed", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  fireEvent.click(screen.getByRole("button", { name: labels.open }));
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  const image = within(dialog).getByRole("img", { name: "Example" });
  fireEvent.pointerDown(image, { pointerType: "mouse", clientX: 0, clientY: 0 });
  fireEvent.click(image, { clientX: 20, clientY: 0 });
  expect(dialog.getAttribute("data-zoomed")).toBe("false");
  fireEvent.pointerDown(image, { pointerType: "mouse", clientX: 0, clientY: 0 });
  fireEvent.click(image, { clientX: 0, clientY: 0 });
  await waitFor(() => expect(dialog.getAttribute("data-zoomed")).toBe("true"));
  fireEvent.keyDown(document, { key: "ArrowRight" });
  expect(dialog.getAttribute("data-zoomed")).toBe("false");
});

it("switches images from the page arrows without opening the viewer", () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  const previous = screen.getByRole("button", { name: labels.previous }) as HTMLButtonElement;
  const next = screen.getByRole("button", { name: labels.next }) as HTMLButtonElement;
  expect(previous.disabled).toBe(true);
  expect(trigger.querySelector("button")).toBeNull();
  fireEvent.click(next);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(within(trigger).getByRole("img").getAttribute("src")).toContain(encodeURIComponent("/r2-assets/example/003.webp"));
  expect(next.disabled).toBe(true);
  fireEvent.click(previous);
  expect(within(trigger).getByRole("img").getAttribute("src")).toContain(encodeURIComponent("/lenses/example.webp"));
});

it("uses an in-image counter instead of one mobile button per image", () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  expect(within(trigger).getByText("1 / 2")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Image 2" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: labels.next }));
  expect(within(trigger).getByText("2 / 2")).toBeTruthy();
});

it("keeps the main carousel synchronized with the viewer and restores selection", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }, { id: "001", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  const main = mocks.instances[0];
  act(() => main.scrollTo(1));
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Image 3" }));
  await waitFor(() => expect(main.selectedScrollSnap()).toBe(2));
  fireEvent.click(within(dialog).getByRole("button", { name: labels.close }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(trigger).toBe(document.activeElement));
  fireEvent.click(trigger);
  const reopened = await screen.findByRole("dialog", { name: "Example" });
  expect(within(reopened).getByRole("button", { name: "Image 3" }).getAttribute("aria-pressed")).toBe("true");
});

it("keeps the active carousel's motion intact when its selected index changes", () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  const main = mocks.instances[0];
  act(() => main.scrollTo(1));
  expect(main.scrollTo).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole("button", { name: "Image 2" })[0].getAttribute("aria-pressed")).toBe("true");
});

it("renders only the selected slide to assistive technology", () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }, { id: "001", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  expect(within(trigger).getAllByRole("img", { hidden: true })).toHaveLength(3);
  expect(within(trigger).getAllByRole("img")).toHaveLength(1);
});

it("unsubscribes from carousel events on unmount", () => {
  const { unmount } = render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  const main = mocks.instances[0];
  unmount();
  expect(main.off).toHaveBeenCalledWith("select", expect.any(Function));
  expect(main.off).toHaveBeenCalledWith("reInit", expect.any(Function));
});

it("uses classified product assets without mixing technical figures into the product carousel", () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "001", role: "mtf" }, { id: "003", role: "product" }] }} labels={labels} />);
  const trigger = screen.getByRole("button", { name: labels.open });
  expect(trigger.querySelectorAll('[data-slot="gallery-slide"]')).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "Image 2" })[0]);
  expect(within(trigger).getByRole("img").getAttribute("src")).toContain(encodeURIComponent("/r2-assets/example/003.webp"));
});

it("shows a localized load error, clears it on the next slide, and still allows closing", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example", images: [{ id: "003", role: "product" }] }} labels={labels} />);
  fireEvent.click(screen.getByRole("button", { name: labels.open }));
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  fireEvent.error(within(dialog).getByRole("img", { name: "Example" }));
  expect(within(dialog).getByRole("alert").textContent).toBe(labels.error);
  fireEvent.keyDown(document, { key: "ArrowRight" });
  expect(within(dialog).queryByRole("alert")).toBeNull();
  expect(within(dialog).getByRole("img", { name: "Example" })).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: labels.close }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("removes the viewer on unmount", async () => {
  const { unmount } = render(<LensImageGallery lens={{ id: "example", model: "Example" }} labels={labels} />);
  fireEvent.click(screen.getByRole("button", { name: labels.open }));
  await screen.findByRole("dialog", { name: "Example" });
  unmount();
  expect(document.body.querySelector('[role="dialog"]')).toBeNull();
});

it("opens a single primary image without paging controls", async () => {
  render(<LensImageGallery lens={{ id: "example", model: "Example" }} labels={labels} />);
  expect(screen.getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual([labels.open]);
  fireEvent.click(screen.getByRole("button", { name: labels.open }));
  const dialog = await screen.findByRole("dialog", { name: "Example" });
  expect(within(dialog).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual([labels.close]);
  expect(within(dialog).getByRole("img", { name: "Example" })).toBeTruthy();
});
