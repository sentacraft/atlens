// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog, DialogCancel, DialogCloseButton, DialogPopup, DialogTitle } from "../dialog";

const viewport = vi.hoisted(() => ({ wide: true }));
vi.mock("@/hooks/useViewport", async (importActual) => ({
  ...(await importActual<typeof import("@/hooks/useViewport")>()),
  useBreakpoint: () => viewport.wide,
}));

afterEach(() => {
  cleanup();
  viewport.wide = true;
});

function renderForm() {
  render(
    <Dialog open onOpenChange={() => {}}>
      <DialogPopup>
        <DialogTitle>Add a lens</DialogTitle>
        <DialogCancel>Cancel</DialogCancel>
      </DialogPopup>
    </Dialog>,
  );
}

describe("DialogCancel", () => {
  it("shows the Cancel in a centered dialog", () => {
    renderForm();

    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  // A Cancel beside the main action got tapped to put the keyboard away, closing the drawer.
  it("leaves the Cancel out of a drawer, which closes by swipe or the backdrop", () => {
    viewport.wide = false;
    renderForm();

    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });
});

describe("DialogCloseButton", () => {
  function renderCloseButton() {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogPopup>
          <DialogTitle>Details</DialogTitle>
          <DialogCloseButton aria-label="Close" />
        </DialogPopup>
      </Dialog>,
    );
  }

  it("shows the top-right close button in a centered dialog", () => {
    renderCloseButton();

    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("leaves the top-right close button out of a phone drawer", () => {
    viewport.wide = false;
    renderCloseButton();

    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });
});

describe("Dialog", () => {
  function renderDialog(onOpenChange: (open: boolean) => void, dismissOnOutsidePress?: boolean) {
    render(
      <Dialog open onOpenChange={onOpenChange} dismissOnOutsidePress={dismissOnOutsidePress}>
        <DialogPopup>
          <DialogTitle>Sign in</DialogTitle>
        </DialogPopup>
      </Dialog>,
    );
  }

  async function pressOutside() {
    const outside = document.querySelector<HTMLElement>('[data-slot="dialog-backdrop"]')!;
    await act(async () => {
      fireEvent.pointerDown(outside, { pointerType: "mouse", button: 0 });
      fireEvent.mouseDown(outside, { button: 0 });
      fireEvent.pointerUp(outside, { pointerType: "mouse", button: 0 });
      fireEvent.mouseUp(outside, { button: 0 });
      fireEvent.click(outside, { button: 0 });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  // A stray click beside a centered dialog threw away what had been typed into it.
  it("keeps a centered dialog open when the visitor presses outside it", async () => {
    const onOpenChange = vi.fn();
    renderDialog(onOpenChange);

    await pressOutside();

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes a centered dialog on outside press only when it opts in", async () => {
    const onOpenChange = vi.fn();
    renderDialog(onOpenChange, true);

    fireEvent.click(screen.getByRole("heading", { name: "Sign in" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    await pressOutside();

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "outside-press" }));
  });

  it("still closes a drawer on outside press without opting in", async () => {
    viewport.wide = false;
    const onOpenChange = vi.fn();
    renderDialog(onOpenChange);

    await pressOutside();

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "outside-press" }));
  });

  it("still closes a centered dialog with Escape", async () => {
    const onOpenChange = vi.fn();
    renderDialog(onOpenChange);

    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    });

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });

  // A sign-in drawer kept the centered dialog's max-w-md and sat in the left 448px of a 563px window.
  it("spans the full width as a drawer, whatever width the centered dialog asks for", () => {
    viewport.wide = false;
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogPopup className="max-w-md">
          <DialogTitle>Sign in</DialogTitle>
        </DialogPopup>
      </Dialog>,
    );

    const popup = document.querySelector('[data-slot="dialog-content"]')!;
    expect(popup).not.toHaveClass("max-w-md");
    expect(popup).toHaveClass("max-w-none");
  });
});
