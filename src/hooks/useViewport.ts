"use client";

import { useCallback, useSyncExternalStore } from "react";
import { breakpointQuery, matchesBreakpoint, type Breakpoint } from "@/lib/breakpoints";
import { isMobileUserAgent, isWeChatUserAgent } from "@/lib/share-env";

// A viewport check, not a device check: see useIsMobileDevice.
export function useBreakpoint(bp: Breakpoint): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = breakpointQuery(bp);
      if (!mq) {
        return () => {};
      }
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    [bp],
  );

  const getSnapshot = useCallback(() => matchesBreakpoint(bp), [bp]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

// A device check, not a viewport check: a narrow desktop window is still desktop.
function getMobileSnapshot(): boolean {
  return isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

// Desktop on the server keeps pages static; the client corrects it after hydration.
function getMobileServerSnapshot(): boolean {
  return false;
}

function subscribeMobile(): () => void {
  return () => {};
}

export function useIsMobileDevice(): boolean {
  return useSyncExternalStore(subscribeMobile, getMobileSnapshot, getMobileServerSnapshot);
}

function getWeChatSnapshot(): boolean {
  return isWeChatUserAgent(navigator.userAgent);
}

/** WeChat's in-app browser, on a phone or the desktop client. */
export function useIsWeChatBrowser(): boolean {
  return useSyncExternalStore(subscribeMobile, getWeChatSnapshot, getMobileServerSnapshot);
}
