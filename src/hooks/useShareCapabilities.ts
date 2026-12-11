"use client";

import { useEffect, useState } from "react";
import { useBreakpoint } from "@/hooks/useViewport";
import { detectBrowserShareEnv, type ShareDevice, type ShareEnv } from "@/lib/share-env";

export interface ShareCapabilities {
  mounted: boolean;
  /** Viewport width only: picks the popover or the drawer. */
  usePopoverLayout: boolean;
  device: ShareDevice;
  isDesktopDevice: boolean;
  canNativeShareLink: boolean;
  canNativeShareFile: boolean;
}

export function useShareCapabilities(): ShareCapabilities {
  const [env, setEnv] = useState<ShareEnv | null>(null);
  const usePopoverLayout = useBreakpoint("sm");

  useEffect(() => { setEnv(detectBrowserShareEnv()); }, []);

  return {
    mounted: env !== null,
    usePopoverLayout,
    device: env?.device ?? "desktop",
    isDesktopDevice: env?.isDesktopDevice ?? true,
    canNativeShareLink: env?.canNativeShareLink ?? false,
    canNativeShareFile: env?.canNativeShareFile ?? false,
  };
}
