// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { CornerDockProvider, PageFloatingActions } from "../CornerDock";
import type { Lens } from "@/lib/types";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/share/LensShareButton", () => ({
  LensShareButton: () => <button type="button">share-trigger</button>,
}));
vi.mock("@/components/support/RevisitPrompt", () => ({
  default: () => <section aria-labelledby="revisit-prompt-title">revisit-card</section>,
}));

const SAMPLE_LENS = { id: "fujifilm-xf-35mmf14-r-x" } as Lens;

function setScrollY(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: y });
}

beforeEach(() => {
  setScrollY(0);
});

afterEach(() => {
  cleanup();
});

describe("CornerDockProvider and PageFloatingActions", () => {
  it("portals back-to-top and share FAB above RevisitPrompt in fixed DOM order", () => {
    render(
      <CornerDockProvider>
        <main>
          <PageFloatingActions share={{ lenses: [SAMPLE_LENS] }} />
        </main>
      </CornerDockProvider>,
    );

    const dock = screen.getByTestId("corner-dock");
    const backToTop = dock.querySelector('button[aria-label="backToTop"]');
    const shareFab = within(dock).getByTestId("share-fab");
    const revisit = dock.querySelector('section[aria-labelledby="revisit-prompt-title"]');

    expect(backToTop).not.toBeNull();
    expect(revisit).not.toBeNull();
    expect(backToTop!.compareDocumentPosition(shareFab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(shareFab.compareDocumentPosition(revisit!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("syncs scroll visibility on mount and on scroll events", () => {
    setScrollY(600);
    render(
      <CornerDockProvider>
        <PageFloatingActions share={{ lenses: [SAMPLE_LENS] }} />
      </CornerDockProvider>,
    );

    const dock = screen.getByTestId("corner-dock");
    const backToTop = within(dock).getByRole("button", { name: "backToTop" });
    const shareFab = within(dock).getByTestId("share-fab");

    expect(backToTop).toHaveAttribute("data-visible", "true");
    expect(backToTop).toHaveAttribute("aria-hidden", "false");
    expect(shareFab).toHaveAttribute("data-visible", "true");
    expect(shareFab).toHaveAttribute("aria-hidden", "false");

    act(() => {
      setScrollY(100);
      window.dispatchEvent(new Event("scroll"));
    });

    expect(backToTop).toHaveAttribute("data-visible", "false");
    expect(backToTop).toHaveAttribute("aria-hidden", "true");
    expect(shareFab).toHaveAttribute("data-visible", "false");
    expect(shareFab).toHaveAttribute("aria-hidden", "true");
  });

  it("omits ShareFAB when share lenses are empty and cleans up portal on unmount", () => {
    const { rerender } = render(
      <CornerDockProvider>
        <PageFloatingActions share={{ lenses: [] }} />
      </CornerDockProvider>,
    );

    const dock = screen.getByTestId("corner-dock");
    expect(within(dock).queryByTestId("share-fab")).toBeNull();
    expect(dock.querySelector('button[aria-label="backToTop"]')).not.toBeNull();

    rerender(
      <CornerDockProvider>
        <div />
      </CornerDockProvider>,
    );

    expect(dock.querySelector('button[aria-label="backToTop"]')).toBeNull();
  });
});
