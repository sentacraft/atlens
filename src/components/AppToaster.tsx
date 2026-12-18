"use client";

import { Toaster } from "sonner";

export default function AppToaster() {
  // Set both offsets with an object: sonner swaps to mobileOffset below 600px, and a bare string
  // applies to every edge and squeezes the mobile toast to a sliver.
  const offset = { top: "calc(var(--nav-height) + 0.75rem)" };
  return (
    <Toaster
      position="top-center"
      offset={offset}
      mobileOffset={offset}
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
