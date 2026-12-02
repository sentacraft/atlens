"use client";

import { Toaster } from "sonner";
import { useBreakpoint } from "@/hooks/useViewport";

export default function AppToaster() {
  const isDesktop = useBreakpoint("sm");

  // Set both offsets: sonner swaps to mobileOffset on mobile. Object form only: a bare string
  // applies to every edge and squeezes the mobile toast to a sliver.
  const mobileBottom = "calc(var(--compare-bar-height, 0px) + var(--page-bottom-inset) + 0.75rem)";
  return (
    <Toaster
      position={isDesktop ? "top-center" : "bottom-center"}
      offset={isDesktop
        ? { top: "calc(var(--nav-height) + 1rem)" }
        : { bottom: mobileBottom }}
      mobileOffset={{ bottom: mobileBottom }}
      toastOptions={{
        classNames: {
          toast: "rounded-2xl! border-zinc-200! bg-white! px-4! py-3! text-sm! text-zinc-900! shadow-lg!",
          title: "font-medium!",
          description: "text-zinc-500!",
          actionButton: "h-8! rounded-lg! bg-zinc-900! px-3! text-xs! font-medium! text-white! hover:bg-zinc-800!",
          cancelButton: "h-8! rounded-lg! bg-zinc-100! px-3! text-xs! font-medium! text-zinc-700! hover:bg-zinc-200!",
        },
      }}
    />
  );
}
