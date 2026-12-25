"use client";

import { useEffect } from "react";
import { SITE } from "@/config/site";
import { accountUser, authClient } from "@/lib/auth-client";

const DELAY_MS = 3000;

/**
 * Offers Google One Tap to a visitor without an account, a few seconds after the page finishes
 * loading, while the sign-in dialog is closed. Waiting for `window.load` ensures slow or blocked
 * networks do not hold up the initial page load or progress bar if Google Identity Services is
 * unreachable. Production only: Google accepts One Tap only from origins listed for the client.
 */
export default function OneTapPrompt({ paused }: { paused: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  const signedIn = Boolean(accountUser(session));

  useEffect(() => {
    if (paused || isPending || signedIn || window.location.host !== SITE.host) {
      return;
    }

    let timerId: number | undefined;
    const schedule = () => {
      timerId = window.setTimeout(() => {
        void authClient.oneTap({ callbackURL: window.location.href }).catch(() => {});
      }, DELAY_MS);
    };

    if (document.readyState === "complete") {
      schedule();
      return () => {
        if (timerId !== undefined) {
          window.clearTimeout(timerId);
        }
      };
    }

    window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [paused, isPending, signedIn]);

  return null;
}
