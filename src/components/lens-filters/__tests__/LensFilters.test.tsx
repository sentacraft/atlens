// @vitest-environment jsdom
import { useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { defaultFilters, type FilterState, type AvailableFilterOptions } from "@/lib/lens/lens";
import type { Mount } from "@/lib/types";
import messages from "@/messages/en.json";
import LensFilters from "../LensFilters";

const viewport = vi.hoisted(() => ({ desktop: true }));

vi.mock("../LensFilters.telemetry", () => ({ useFiltersTelemetry: vi.fn() }));
vi.mock("@/hooks/useViewport", async (importActual) => ({
  ...(await importActual<typeof import("@/hooks/useViewport")>()),
  useBreakpoint: () => viewport.desktop,
}));

const available: AvailableFilterOptions = {
  brands: ["fujifilm"], types: ["prime", "zoom"], focusModes: ["auto", "manual"],
  focalCategories: ["wide", "standard"], features: [], opticalTraits: [], focusMotorClasses: [],
  filterSizes: [52, 62],
};

const active40: FilterState = { ...defaultFilters, focalLength: { value: 40, reference: "equivalent" } };

function Harness({ initial = defaultFilters, mount = "X" }: { initial?: FilterState; mount?: Mount }) {
  const [filters, setFilters] = useState(initial);
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <LensFilters filters={filters} available={available} mount={mount} onFiltersChange={setFilters} activeFilterCount={filters.focalLength?.value != null || filters.focalCategory !== null ? 1 : 0} onReset={() => setFilters(defaultFilters)} assistSlot={null} />
      <output data-testid="filters">{JSON.stringify(filters)}</output>
    </NextIntlClientProvider>
  );
}

function current(): FilterState {
  return JSON.parse(screen.getByTestId("filters").textContent ?? "{}");
}

function focalGroup() {
  return within(screen.getByRole("group", { name: "Focal length" }));
}

async function openCoverage(trigger: string | RegExp = "Match a focal length") {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  return (await screen.findByRole("textbox", { name: "Custom focal length" })) as HTMLInputElement;
}

function reference(name: string) {
  return screen.getByRole("radio", { name });
}

afterEach(() => {
  cleanup();
  viewport.desktop = true;
});

describe("LensFilters focal coverage popover", () => {
  it("opens with the tolerance note visible and leaves the filters untouched until applied", async () => {
    const initial = { ...defaultFilters, focalCategory: "wide" as const };
    render(<Harness initial={initial} />);
    const input = await openCoverage();
    expect(screen.getByText(messages.LensList.focalTolerance)).toBeTruthy();
    expect(input.value).toBe("");
    expect(reference("Actual").getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(current()).toEqual(initial);
    expect(focalGroup().getByRole("button", { name: /^Standard/ })).toBeTruthy();
    expect(focalGroup().getByRole("button", { name: /^Wide/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("closes on Escape without applying the draft", async () => {
    render(<Harness />);
    const input = await openCoverage();
    fireEvent.change(input, { target: { value: "40" } });
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Custom focal length" })).toBeNull());
    expect(current().focalLength).toBeNull();
  });

  it("applies with Enter, deselects All and shows the active chip", async () => {
    render(<Harness initial={{ ...defaultFilters, focalCategory: "wide" }} />);
    const input = await openCoverage();
    fireEvent.change(input, { target: { value: "40" } });
    expect(current().focalLength).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(current().focalLength).toEqual({ value: 40, reference: "actual" });
    expect(current().focalCategory).toBeNull();
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Custom focal length" })).toBeNull());
    expect(screen.getByRole("button", { name: "Covering 40mm Actual" })).toBeTruthy();
    expect(focalGroup().getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("applies with the Apply button", async () => {
    render(<Harness />);
    fireEvent.change(await openCoverage(), { target: { value: "85" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(current().focalLength).toEqual({ value: 85, reference: "actual" });
  });

  it("keeps the draft number unchanged when switching the reference", async () => {
    render(<Harness />);
    const input = await openCoverage();
    fireEvent.change(input, { target: { value: "40" } });
    fireEvent.click(reference("Equiv."));
    expect(reference("Equiv.").getAttribute("aria-checked")).toBe("true");
    expect(input.value).toBe("40");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(current().focalLength).toEqual({ value: 40, reference: "equivalent" });
    expect(screen.getByRole("button", { name: "Covering 40mm Equiv." })).toBeTruthy();
  });

  it("switches the reference without touching an empty draft", async () => {
    render(<Harness />);
    const input = await openCoverage();
    fireEvent.click(reference("Equiv."));
    expect(input.value).toBe("");
    expect(current().focalLength).toBeNull();
  });

  it("reopens an applied coverage pre-filled and clears it", async () => {
    render(<Harness initial={{ ...defaultFilters, focalLength: { value: 40, reference: "equivalent" } }} />);
    const input = await openCoverage("Covering 40mm Equiv.");
    expect(input.value).toBe("40");
    expect(reference("Equiv.").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(current().focalLength).toBeNull();
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Custom focal length" })).toBeNull());
    expect(screen.getByRole("button", { name: "Match a focal length" })).toBeTruthy();
  });

  it("clears an applied coverage when the draft is emptied and applied", async () => {
    render(<Harness initial={active40} />);
    fireEvent.change(await openCoverage("Covering 40mm Equiv."), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(current().focalLength).toBeNull();
  });

  it("offers no Clear before coverage is applied", async () => {
    render(<Harness />);
    await openCoverage();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("keeps the popover open on an invalid draft and the applied coverage unchanged", async () => {
    render(<Harness initial={active40} />);
    const input = await openCoverage("Covering 40mm Equiv.");
    fireEvent.change(input, { target: { value: "-2" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Custom focal length" })).toBe(input);
    expect(current().focalLength).toEqual({ value: 40, reference: "equivalent" });
    fireEvent.change(input, { target: { value: "55" } });
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("forgets an abandoned draft the next time it opens", async () => {
    render(<Harness initial={active40} />);
    const input = await openCoverage("Covering 40mm Equiv.");
    fireEvent.change(input, { target: { value: "55" } });
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Custom focal length" })).toBeNull());
    expect((await openCoverage("Covering 40mm Equiv.")).value).toBe("40");
  });

  it("uses All to exit coverage", () => {
    render(<Harness initial={active40} />);
    fireEvent.click(focalGroup().getByRole("button", { name: "All" }));
    expect(current().focalLength).toBeNull();
    expect(current().focalCategory).toBeNull();
    expect(screen.getByRole("button", { name: "Match a focal length" })).toBeTruthy();
  });

  it("uses a focal preset to exit coverage without a separate mode switch", () => {
    render(<Harness initial={active40} />);
    fireEvent.click(focalGroup().getByRole("button", { name: /^Standard/ }));
    expect(current().focalLength).toBeNull();
    expect(current().focalCategory).toBe("standard");
    expect(screen.queryByRole("button", { name: /^Covering/ })).toBeNull();
  });

  it("switches the focal preset instead of accumulating", () => {
    render(<Harness initial={{ ...defaultFilters, focalCategory: "wide" }} />);
    fireEvent.click(focalGroup().getByRole("button", { name: /^Standard/ }));
    expect(current().focalCategory).toBe("standard");
    expect(focalGroup().getByRole("button", { name: /^Wide/ }).getAttribute("aria-pressed")).toBe("false");
    expect(focalGroup().getByRole("button", { name: /^Standard/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the focal preset when the active one is pressed again", () => {
    render(<Harness initial={{ ...defaultFilters, focalCategory: "standard" }} />);
    expect(focalGroup().getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(focalGroup().getByRole("button", { name: /^Standard/ }));
    expect(current().focalCategory).toBeNull();
    expect(focalGroup().getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("renders the active focal preset without a check mark", () => {
    render(<Harness initial={{ ...defaultFilters, focalCategory: "standard" }} />);
    const pill = focalGroup().getByRole("button", { name: /^Standard/ });
    expect(pill.getAttribute("aria-pressed")).toBe("true");
    expect(pill.querySelector("svg")).toBeNull();
  });

  it("shows each focal category's physical range for the mount", () => {
    const { unmount } = render(<Harness mount="X" />);
    expect(focalGroup().getByRole("button", { name: /^Standard/ }).textContent).toContain("24–46mm");
    unmount();
    render(<Harness mount="G" />);
    expect(focalGroup().getByRole("button", { name: /^Standard/ }).textContent).toContain("45–88mm");
  });

  it("restores the idle chip on reset", () => {
    render(<Harness initial={active40} />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(current().focalLength).toBeNull();
    expect(screen.getByRole("button", { name: "Match a focal length" })).toBeTruthy();
  });

  it("shows a bottom drawer on phones with full reference labels and no Cancel", async () => {
    viewport.desktop = false;
    render(<Harness initial={active40} />);
    const input = await openCoverage("Covering 40mm Equiv.");
    expect(await screen.findByRole("dialog", { name: "Match a focal length" })).toBeTruthy();
    expect(screen.getByText(messages.LensList.focalTolerance)).toBeTruthy();
    expect(reference("Equiv. (FF)").getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("button", { name: /cancel/i })).toBeNull();
    fireEvent.click(reference("Actual"));
    expect(input.value).toBe("40");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(current().focalLength).toEqual({ value: 40, reference: "actual" });
  });

  it("shows the chosen filter size on its menu trigger and counts it under more filters", () => {
    render(<Harness initial={{ ...defaultFilters, filterMm: 62 }} />);
    expect(screen.getByRole("button", { name: "Filter size" }).textContent).toContain("ø62mm");
    expect(screen.getByRole("button", { name: /More filters/i }).textContent).toContain("1");
  });

  it("omits the filter size row when no lens has a filter thread", () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LensFilters
          filters={defaultFilters}
          available={{ ...available, filterSizes: [] }}
          mount="X"
          onFiltersChange={vi.fn()}
          activeFilterCount={0}
          onReset={vi.fn()}
          assistSlot={null}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("button", { name: "Filter size" })).toBeNull();
  });

  it("mounts assistSlot only once in the DOM across desktop and mobile layouts", () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LensFilters
          filters={defaultFilters}
          available={available}
          mount="X"
          onFiltersChange={vi.fn()}
          activeFilterCount={1}
          onReset={vi.fn()}
          assistSlot={<button type="button">Assist</button>}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole("button", { name: "Assist" })).toHaveLength(1);
  });
});
