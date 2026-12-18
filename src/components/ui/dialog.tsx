"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { ACTION_QUIET_CLS, DRAWER_BACKDROP_MOTION_CLS, DRAWER_POPUP_MOTION_CLS, ICON_CLOSE_BTN_CLS } from "@/config/ui-tokens";
import { useBreakpoint } from "@/hooks/useViewport";

const DialogModeContext = React.createContext<"dialog" | "drawer">("dialog");
function useDialogMode() {
  return React.useContext(DialogModeContext);
}

function Dialog({
  open,
  onOpenChange,
  children,
  responsive = true,
  dismissOnOutsidePress = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  responsive?: boolean;
  dismissOnOutsidePress?: boolean;
}) {
  const isDesktop = useBreakpoint("sm");
  const mode = responsive && !isDesktop ? "drawer" : "dialog";

  return (
    <DialogModeContext value={mode}>
      {mode === "drawer" ? (
        <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange} swipeDirection="down">
          <DrawerPrimitive.VirtualKeyboardProvider>{children}</DrawerPrimitive.VirtualKeyboardProvider>
        </DrawerPrimitive.Root>
      ) : (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} disablePointerDismissal={!dismissOnOutsidePress}>
          {children}
        </DialogPrimitive.Root>
      )}
    </DialogModeContext>
  );
}

// iOS keeps fixed elements on the layout viewport, under the keyboard; VirtualKeyboardProvider
// reports the keyboard's height, and the drawer sits on top of it and shrinks to fit above.
// It may reach 2.5rem below the notch, measured on what is visible now: Chrome on iOS keeps a
// toolbar at each edge, and its small viewport leaves too little for a fixed share.
const DRAWER_KEYBOARD_CLS =
  "fixed inset-x-0 bottom-[var(--drawer-keyboard-inset,0px)] max-h-[calc(var(--visible-height)_-_var(--drawer-keyboard-inset,0px)_-_var(--safe-inset-top)_-_2.5rem)]";

function DialogPortal({ children }: { children: React.ReactNode }) {
  const mode = useDialogMode();
  const Primitive = mode === "drawer" ? DrawerPrimitive.Portal : DialogPrimitive.Portal;
  return <Primitive>{children}</Primitive>;
}

/** `forceRender` keeps the backdrop on a dialog nested in another one, where Base UI leaves it out. */
function DialogBackdrop({ className, forceRender }: { className?: string; forceRender?: boolean }) {
  const mode = useDialogMode();

  return mode === "drawer" ? (
    <DrawerPrimitive.Backdrop
      forceRender={forceRender}
      data-slot="dialog-backdrop"
      className={cn("fixed inset-0 bg-zinc-950/55 backdrop-blur-sm", DRAWER_BACKDROP_MOTION_CLS, className)}
    />
  ) : (
    <DialogPrimitive.Backdrop
      forceRender={forceRender}
      data-slot="dialog-backdrop"
      className={cn(`fixed inset-0 bg-zinc-950/55 backdrop-blur-sm`, className)}
    />
  );
}

// `render` is omitted so callers cannot break the portal structure.
type DialogRawPopupProps = Omit<DialogPrimitive.Popup.Props, "render" | "className" | "style"> & {
  className?: string;
  style?: React.CSSProperties;
};

function DialogRawPopup({ className, children, ...props }: DialogRawPopupProps) {
  const mode = useDialogMode();

  return mode === "drawer" ? (
    <DrawerPrimitive.Viewport>
      <DrawerPrimitive.Popup data-slot="dialog-content" className={className} {...props}>
        {children}
      </DrawerPrimitive.Popup>
    </DrawerPrimitive.Viewport>
  ) : (
    <DialogPrimitive.Popup data-slot="dialog-content" className={className} {...props}>
      {children}
    </DialogPrimitive.Popup>
  );
}

function DialogPopup({ className, children, ...props }: DialogRawPopupProps) {
  const mode = useDialogMode();

  return (
    <DialogPortal>
      <DialogBackdrop />
      {mode === "drawer" ? (
        <DialogRawPopup
          className={cn(
            `flex flex-col border border-b-0 border-zinc-200 bg-white p-0 pb-[var(--safe-inset-bottom)] shadow-2xl`,
            DRAWER_KEYBOARD_CLS,
            DRAWER_POPUP_MOTION_CLS,
            "data-[nested-drawer-open]:scale-[0.94] data-[nested-drawer-open]:opacity-40",
            className,
            "max-w-none rounded-t-2xl rounded-b-none"
          )}
          {...props}
        >
          <div className="flex shrink-0 touch-none justify-center pb-1 pt-3">
            <div className="h-1 w-10 rounded-full bg-zinc-300" />
          </div>
          {children}
        </DialogRawPopup>
      ) : (
        <DialogRawPopup
          className={cn(
            `fixed rounded-2xl border border-zinc-200 bg-white p-0 shadow-2xl`,
            "left-1/2 top-1/2 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2",
            "origin-[var(--transform-origin)] duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-90 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-90",
            className
          )}
          {...props}
        >
          {children}
        </DialogRawPopup>
      )}
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const mode = useDialogMode();
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 py-4 pl-5", mode === "drawer" ? "pr-5" : "pr-14", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex items-center justify-end gap-3 px-5 py-4 border-t border-zinc-200", className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg font-semibold tracking-tight text-zinc-950", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-zinc-500", className)}
      {...props}
    />
  );
}

function DialogClose({ className, ...props }: Omit<DialogPrimitive.Close.Props, "children"> & { children?: React.ReactNode }) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      className={className}
      {...props}
    />
  );
}

/**
 * The top-right close icon button for a centered dialog. Phone drawers leave it out: they close
 * by swipe or pressing the backdrop, matching DialogCancel.
 */
function DialogCloseButton({
  className,
  ...props
}: Omit<React.ComponentProps<typeof DialogClose>, "children">) {
  const mode = useDialogMode();
  if (mode === "drawer") {
    return null;
  }
  return (
    <DialogClose className={cn(ICON_CLOSE_BTN_CLS, "size-9 shrink-0", className)} {...props}>
      <X className="size-4" />
    </DialogClose>
  );
}

/**
 * The Cancel beside a form's main action. A drawer leaves it out: it closes by swipe or the
 * backdrop, and a Cancel beside the main action gets tapped to put the keyboard away.
 */
function DialogCancel({ className, render, ...props }: React.ComponentProps<typeof DialogClose>) {
  const mode = useDialogMode();
  if (mode === "drawer") {
    return null;
  }
  return <DialogClose render={render} className={render ? className : cn(ACTION_QUIET_CLS, className)} {...props} />;
}

export {
  Dialog,
  DialogPortal,
  DialogBackdrop,
  DialogRawPopup,
  DialogPopup,
  DialogClose,
  DialogCloseButton,
  DialogCancel,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
