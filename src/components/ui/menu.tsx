"use client";

import * as React from "react";
import { Drawer } from "@base-ui/react/drawer";
import { Menu } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import {
  DRAWER_BACKDROP_MOTION_CLS,
  MENU_DRAWER_HEADER_CLS,
  MENU_DRAWER_ITEM_ACTIVE_CLS,
  MENU_DRAWER_ITEM_CLS,
  MENU_DRAWER_ITEM_DANGER_CLS,
  MENU_DRAWER_POPUP_CLS,
  MENU_ITEM_CLS,
  MENU_ITEM_DANGER_CLS,
  MENU_POPUP_CLS,
} from "@/config/ui-tokens";
import { useBreakpoint } from "@/hooks/useViewport";
import { cn } from "@/lib/utils";

type MenuMode = "popover" | "drawer";

interface MenuContextValue {
  mode: MenuMode;
  open: boolean;
  setOpen: (open: boolean) => void;
}

// Popover parts are Base UI's own and need no state from here, so the default is the popover.
const MenuContext = React.createContext<MenuContextValue>({ mode: "popover", open: false, setOpen: () => {} });

export function useMenuMode(): MenuMode {
  return React.useContext(MenuContext).mode;
}

/** A menu is a popover from `sm` up and a bottom drawer below it; the parts that follow adapt to whichever this picks. */
export function MenuRoot({ onOpenChange, children }: { onOpenChange?: (open: boolean) => void; children: React.ReactNode }) {
  const isDesktop = useBreakpoint("sm");
  if (isDesktop) {
    return <Menu.Root onOpenChange={onOpenChange}>{children}</Menu.Root>;
  }
  return <DrawerMenuRoot onOpenChange={onOpenChange}>{children}</DrawerMenuRoot>;
}

function DrawerMenuRoot({ onOpenChange, children }: { onOpenChange?: (open: boolean) => void; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const change = React.useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const value = React.useMemo<MenuContextValue>(() => ({ mode: "drawer", open, setOpen: change }), [open, change]);

  return (
    <MenuContext value={value}>
      <Drawer.Root open={open} onOpenChange={change} swipeDirection="down">
        {children}
      </Drawer.Root>
    </MenuContext>
  );
}

type MenuTriggerProps = Omit<React.ComponentPropsWithoutRef<"button">, "className"> & { className?: string };

export function MenuTrigger({ className, onClick, children, ...props }: MenuTriggerProps) {
  const { mode, open, setOpen } = React.useContext(MenuContext);
  if (mode === "popover") {
    return (
      <Menu.Trigger className={className} onClick={onClick} {...props}>
        {children}
      </Menu.Trigger>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      data-popup-open={open ? "" : undefined}
      className={className}
      onClick={(event) => {
        onClick?.(event);
        setOpen(true);
      }}
      {...props}
    >
      {children}
    </button>
  );
}

type MenuPopupProps = Pick<Menu.Positioner.Props, "side" | "align" | "sideOffset"> & {
  /** Sizes the popover. The drawer is always the full width of the screen. */
  className?: string;
  /** `inset` pads the popover on all four sides, so each row's hover keeps a margin. The drawer is the same either way. */
  variant?: "list" | "inset";
  /** A header above the drawer's rows. The popover has none. */
  title?: string;
  /** The drawer's accessible name, when there is no `title`. */
  label?: string;
  children: React.ReactNode;
};

const INSET_POPUP_CLS =
  "origin-(--transform-origin) overflow-hidden rounded-lg border border-zinc-200 bg-white p-1.5 text-sm shadow-xl shadow-zinc-950/20 duration-100 " +
  "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95";

/**
 * The popup of a list menu: a popover with its portal and positioner, or the drawer. Rows fill the
 * popup edge to edge so a row's hover reaches the border; any vertical padding on a `list` popup
 * leaves a white strip above the first row and below the last, so it is cleared here whatever
 * `className` passes. Menus use this, never `Menu.Popup` directly (ESLint enforces it).
 */
export function MenuPopup({
  className,
  variant = "list",
  title,
  label,
  side = "bottom",
  align = "end",
  sideOffset = 6,
  children,
}: MenuPopupProps) {
  const { mode } = React.useContext(MenuContext);

  if (mode === "drawer") {
    const name = label ?? title;
    return (
      <MenuDrawerSheet label={name} title={title}>
        <div role="menu" aria-label={name} className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-0">
          {children}
        </div>
      </MenuDrawerSheet>
    );
  }

  return (
    <Menu.Portal>
      <Menu.Positioner side={side} align={align} sideOffset={sideOffset}>
        <Menu.Popup className={variant === "inset" ? cn(INSET_POPUP_CLS, className) : cn(MENU_POPUP_CLS, className, "py-0")}>
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** The bottom sheet of a drawer menu: backdrop, grab handle and an optional title. Rows go in `children`. */
export function MenuDrawerSheet({ label, title, children }: { label?: string; title?: string; children: React.ReactNode }) {
  return (
    <Drawer.Portal>
      <Drawer.Backdrop
        forceRender
        className={cn("fixed inset-0 bg-zinc-950/55 backdrop-blur-sm", DRAWER_BACKDROP_MOTION_CLS)}
      />
      <Drawer.Viewport>
        <Drawer.Popup aria-label={label} className={MENU_DRAWER_POPUP_CLS}>
          <div className="flex shrink-0 touch-none justify-center pt-3 pb-1.5">
            <div className="h-1 w-10 rounded-full bg-zinc-300" />
          </div>
          {title ? (
            <div className={MENU_DRAWER_HEADER_CLS}>
              <span className="truncate">{title}</span>
            </div>
          ) : null}
          {children}
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  );
}

interface MenuItemProps {
  tone?: "default" | "danger";
  /** Whether choosing the row closes the menu. */
  closeOnClick?: boolean;
  /** The element the row renders as, such as a link. A button by default. */
  render?: React.ReactElement;
  onClick?: React.MouseEventHandler<HTMLElement>;
  /** Applies in both containers. Use the `sm:` variant for what only the popover needs. */
  className?: string;
  children: React.ReactNode;
}

export function MenuItem({ tone = "default", closeOnClick = true, render, onClick, className, children }: MenuItemProps) {
  const { mode, setOpen } = React.useContext(MenuContext);

  if (mode === "popover") {
    return (
      <Menu.Item
        render={render}
        closeOnClick={closeOnClick}
        onClick={onClick}
        className={cn(tone === "danger" ? MENU_ITEM_DANGER_CLS : MENU_ITEM_CLS, className)}
      >
        {children}
      </Menu.Item>
    );
  }

  const element = (render ?? <button type="button" />) as React.ReactElement<React.HTMLAttributes<HTMLElement>>;
  return React.cloneElement(
    element,
    {
      role: "menuitem",
      className: cn(tone === "danger" ? MENU_DRAWER_ITEM_DANGER_CLS : MENU_DRAWER_ITEM_CLS, className),
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        onClick?.(event);
        if (closeOnClick) {
          setOpen(false);
        }
      },
    },
    children,
  );
}

const RadioContext = React.createContext<{ value: string; select: (value: string) => void } | null>(null);

interface MenuRadioGroupProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  "aria-label"?: string;
  "aria-describedby"?: string;
  children: React.ReactNode;
}

export function MenuRadioGroup<T extends string>({ value, onValueChange, children, ...aria }: MenuRadioGroupProps<T>) {
  const { mode } = React.useContext(MenuContext);

  if (mode === "popover") {
    return (
      <Menu.RadioGroup value={value} onValueChange={onValueChange} {...aria}>
        {children}
      </Menu.RadioGroup>
    );
  }
  return (
    <RadioContext value={{ value, select: (next) => onValueChange(next as T) }}>
      <div role="group" {...aria}>
        {children}
      </div>
    </RadioContext>
  );
}

interface MenuRadioItemProps<T extends string> {
  value: T;
  closeOnClick?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** A single-choice row with its check at the end. */
export function MenuRadioItem<T extends string>({ value, closeOnClick = true, className, children }: MenuRadioItemProps<T>) {
  const { mode, setOpen } = React.useContext(MenuContext);
  const radio = React.useContext(RadioContext);

  if (mode === "popover") {
    return (
      <Menu.RadioItem value={value} closeOnClick={closeOnClick} className={cn(MENU_ITEM_CLS, "justify-between", className)}>
        {children}
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          <Menu.RadioItemIndicator>
            <Check className="size-3.5" />
          </Menu.RadioItemIndicator>
        </span>
      </Menu.RadioItem>
    );
  }

  const checked = radio?.value === value;
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      onClick={() => {
        if (!checked) {
          radio?.select(value);
        }
        if (closeOnClick) {
          setOpen(false);
        }
      }}
      className={cn(MENU_DRAWER_ITEM_CLS, "justify-between", checked && MENU_DRAWER_ITEM_ACTIVE_CLS, className)}
    >
      {children}
      {checked ? <Check className="size-[18px] shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

interface MenuCheckboxItemProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  closeOnClick?: boolean;
  /** Draws its own checkbox; the row only lays it out. */
  children: React.ReactNode;
}

const INSET_CHECKBOX_ITEM_CLS = "relative flex cursor-pointer items-center gap-2 px-3 py-2 outline-none pointer-fine:data-highlighted:bg-zinc-100";

/** A multiple-choice row for an `inset` popup, which stays open after a pick. */
export function MenuCheckboxItem({ checked, onCheckedChange, closeOnClick = false, children }: MenuCheckboxItemProps) {
  const { mode, setOpen } = React.useContext(MenuContext);

  if (mode === "popover") {
    return (
      <Menu.CheckboxItem
        checked={checked}
        onCheckedChange={onCheckedChange}
        closeOnClick={closeOnClick}
        className={INSET_CHECKBOX_ITEM_CLS}
      >
        {children}
      </Menu.CheckboxItem>
    );
  }
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={() => {
        onCheckedChange(!checked);
        if (closeOnClick) {
          setOpen(false);
        }
      }}
      className={MENU_DRAWER_ITEM_CLS}
    >
      {children}
    </button>
  );
}

/**
 * A divider between groups of rows. It has no margin: a margin leaves a white strip between the line
 * and the next row's hover. `inset` is for an `inset` popup, where the line runs across its padding.
 */
export function MenuSeparator({ inset = false }: { inset?: boolean }) {
  const { mode } = React.useContext(MenuContext);
  if (mode === "drawer") {
    return <div role="separator" className="h-px bg-zinc-200" />;
  }
  return <Menu.Separator className={inset ? "-mx-1.5 my-1 h-px bg-zinc-100" : "h-px bg-zinc-200"} />;
}
