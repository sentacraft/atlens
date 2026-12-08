// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Menu } from "@base-ui/react/menu";
import { MENU_ITEM_CLS } from "@/config/ui-tokens";
import {
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "../menu";

const viewport = vi.hoisted(() => ({ wide: true }));
vi.mock("@/hooks/useViewport", async (importActual) => ({
  ...(await importActual<typeof import("@/hooks/useViewport")>()),
  useBreakpoint: () => viewport.wide,
}));

afterEach(() => {
  cleanup();
  viewport.wide = true;
});

function renderMenu(className?: string) {
  render(
    <Menu.Root open>
      <Menu.Trigger>Open</Menu.Trigger>
      <MenuPopup className={className}>
        <Menu.Item className={MENU_ITEM_CLS}>First</Menu.Item>
        <Menu.Item className={MENU_ITEM_CLS}>Last</Menu.Item>
      </MenuPopup>
    </Menu.Root>,
  );
  return screen.getByRole("menu");
}

describe("MenuPopup", () => {
  it("keeps the caller's width and other classes", () => {
    expect(renderMenu("w-64").className).toContain("w-64");
  });

  // A row's hover fills the popup edge to edge; vertical padding left a white strip above the
  // first row and below the last one, in the nav menu, the avatar menu and more.
  it("clears any vertical padding the caller passes, so a row's hover reaches the border", () => {
    const popup = renderMenu("w-64 py-1");

    expect(popup.className).not.toMatch(/(^|\s)py-1(\s|$)/);
    expect(popup.className).toMatch(/(^|\s)py-0(\s|$)/);
  });

  it("clears padding passed as top and bottom padding too", () => {
    const popup = renderMenu("pt-2 pb-2");

    expect(popup.className).not.toMatch(/(^|\s)p[tb]-2(\s|$)/);
  });

  // A margin on the divider left a white strip between the line and the next row's hover.
  it("draws a divider with no vertical margin", () => {
    render(
      <Menu.Root open>
        <Menu.Trigger>Open</Menu.Trigger>
        <MenuPopup>
          <Menu.Item className={MENU_ITEM_CLS}>First</Menu.Item>
          <MenuSeparator />
          <Menu.Item className={MENU_ITEM_CLS}>Last</Menu.Item>
        </MenuPopup>
      </Menu.Root>,
    );

    expect(screen.getByRole("separator").className).not.toMatch(/(^|\s)m[ytb]?-/);
  });
});

describe("a menu on a phone", () => {
  beforeEach(() => {
    viewport.wide = false;
  });

  function renderPhoneMenu() {
    const onPick = vi.fn();
    const onChange = vi.fn();
    const onCheck = vi.fn();
    render(
      <MenuRoot>
        <MenuTrigger>Open</MenuTrigger>
        <MenuPopup title="Sort" className="w-64">
          <MenuItem onClick={onPick}>First</MenuItem>
          <MenuSeparator />
          <MenuRadioGroup value="a" onValueChange={onChange} aria-label="Order">
            <MenuRadioItem value="a">Alpha</MenuRadioItem>
            <MenuRadioItem value="b">Beta</MenuRadioItem>
          </MenuRadioGroup>
          <MenuCheckboxItem checked={false} onCheckedChange={onCheck}>
            Box
          </MenuCheckboxItem>
        </MenuPopup>
      </MenuRoot>,
    );
    return { onPick, onChange, onCheck };
  }

  async function open() {
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    return screen.findByRole("menu", { name: "Sort" });
  }

  it("opens a drawer of touch-sized rows under the title, with no vertical padding on the list", async () => {
    renderPhoneMenu();
    const menu = await open();

    expect(menu.className).toMatch(/(^|\s)py-0(\s|$)/);
    expect(screen.getByText("Sort")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "First" }).className).toMatch(/(^|\s)min-h-12(\s|$)/);
    expect(menu.className).not.toContain("w-64");
  });

  it("closes after a row is chosen", async () => {
    const { onPick } = renderPhoneMenu();
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "First" }));

    expect(onPick).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("checks the current choice, reports a different one, and closes either way", async () => {
    const { onChange } = renderPhoneMenu();
    await open();

    expect(screen.getByRole("menuitemradio", { name: "Alpha" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Beta" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Beta" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith("b");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("does not report the choice that is already current", async () => {
    const { onChange } = renderPhoneMenu();
    await open();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Alpha" }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the drawer open while boxes are ticked", async () => {
    const { onCheck } = renderPhoneMenu();
    await open();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Box" }));

    expect(onCheck).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.getByRole("menu", { name: "Sort" })).toBeInTheDocument();
  });

  it("draws a divider with no vertical margin", async () => {
    renderPhoneMenu();
    await open();

    expect(screen.getByRole("separator").className).not.toMatch(/(^|\s)m[ytb]?-/);
  });
});

describe("a menu on a wide screen", () => {
  it("opens as a popover whose rows are Base UI menu items", async () => {
    render(
      <MenuRoot>
        <MenuTrigger>Open</MenuTrigger>
        <MenuPopup title="Sort" className="w-64">
          <MenuRadioGroup value="a" onValueChange={() => {}} aria-label="Order">
            <MenuRadioItem value="a">Alpha</MenuRadioItem>
          </MenuRadioGroup>
        </MenuPopup>
      </MenuRoot>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open" }));

    const popup = await screen.findByRole("menu");
    expect(popup.className).toContain("w-64");
    expect(screen.queryByText("Sort")).toBeNull();
    expect(screen.getByRole("menuitemradio", { name: "Alpha" })).toHaveAttribute("aria-checked", "true");
  });
});
