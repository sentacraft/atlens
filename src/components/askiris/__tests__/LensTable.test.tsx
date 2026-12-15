// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import LensTable from "../LensTable";
import { resolveLens } from "@/lib/ai/recall";
import { getLensesByMount } from "@/lib/lens/data";

const scroll = vi.hoisted(() => ({ canScrollLeft: false, canScrollRight: false }));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/analytics/analytics", () => ({ track: vi.fn() }));
vi.mock("@/hooks/useScrollAffordance", () => ({
  useScrollAffordance: () => ({ canScrollUp: false, canScrollDown: false, ...scroll }),
}));

afterEach(() => {
  cleanup();
  scroll.canScrollRight = false;
});

const lenses = getLensesByMount("X", "en")
  .slice(0, 2)
  .map((lens) => resolveLens(lens, "en", (brand) => brand));

describe("LensTable expand button", () => {
  it("is offered when the table scrolls sideways and the chat can widen", () => {
    scroll.canScrollRight = true;
    const onExpand = vi.fn();
    render(<LensTable lenses={lenses} columns={["weight"]} onExpand={onExpand} />);
    fireEvent.click(screen.getByRole("button", { name: "expand" }));
    expect(onExpand).toHaveBeenCalledOnce();
  });

  it("is hidden while the table fits", () => {
    render(<LensTable lenses={lenses} columns={["weight"]} onExpand={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "expand" })).toBeNull();
  });

  it("is hidden where the chat cannot widen", () => {
    scroll.canScrollRight = true;
    render(<LensTable lenses={lenses} columns={["weight"]} />);
    expect(screen.queryByRole("button", { name: "expand" })).toBeNull();
  });
});

describe("LensTable length and OIS columns", () => {
  it("shows the barrel length in mm and the stabilization state", () => {
    const stabilized = getLensesByMount("X", "en")
      .filter((lens) => lens.ois && lens.length?.mm != null)
      .slice(0, 1)
      .map((lens) => resolveLens(lens, "en", (brand) => brand));
    render(<LensTable lenses={stabilized} columns={["length", "ois"]} />);

    expect(screen.getByRole("columnheader", { name: "length" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "ois" })).toBeTruthy();
    expect(screen.getByText(`${stabilized[0].length!.mm}mm`)).toBeTruthy();
    expect(screen.getByText(/^yes/)).toBeTruthy();
  });

  it("shows no for a lens without stabilization", () => {
    const plain = getLensesByMount("X", "en")
      .filter((lens) => !lens.ois)
      .slice(0, 1)
      .map((lens) => resolveLens(lens, "en", (brand) => brand));
    render(<LensTable lenses={plain} columns={["ois"]} />);

    expect(screen.getByText("no")).toBeTruthy();
  });
});

it("renders element counts and special glass in the construction column", () => {
  const lens = { ...lenses[0], lensConfiguration: { groups: 10, elements: 15, aspherical: 2, ed: 3 } };
  render(<LensTable lenses={[lens]} columns={["lensConfiguration"]} />);
  expect(screen.getByRole("columnheader", { name: "lensConfiguration" })).toBeInTheDocument();
  expect(screen.getByRole("cell")).toHaveTextContent("10 lcGroups / 15 lcElements 2 lcAspherical · 3 lcEd");
});

describe("LensTable owned lenses", () => {
  it("marks an owned lens after its name, and no other row", () => {
    render(<LensTable lenses={[{ ...lenses[0], owned: true }, lenses[1]]} columns={["weight"]} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("owned")).toBeInTheDocument();
    expect(within(rows[1]).queryByText("owned")).toBeNull();
  });
});

it("drops retired columns persisted in older conversations without crashing", () => {
  render(<LensTable lenses={[lenses[0]]} columns={["weight", "lensMaterial" as never]} />);
  expect(screen.getByRole("columnheader", { name: "weight" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "lensMaterial" })).toBeNull();
});
