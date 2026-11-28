"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { accountUser, authClient } from "@/lib/auth-client";
import { mergeFavorites, userFavoritesQuery } from "@/lib/me/favorites-client";
import {
  getLocalFavoritesServerSnapshot,
  getLocalFavoritesSnapshot,
  removeLocalFavorites,
  subscribeLocalFavorites,
} from "@/lib/me/local-favorites";

export default function LocalFavoritesSync() {
  const t = useTranslations("LensActions");
  const { data: session, isPending } = authClient.useSession();
  const userId = accountUser(session)?.id;
  const queryClient = useQueryClient();
  const localIds = useSyncExternalStore(
    subscribeLocalFavorites,
    getLocalFavoritesSnapshot,
    getLocalFavoritesServerSnapshot,
  );
  const inFlightRef = useRef<string[] | null>(null);
  const lastAttemptedKey = useRef<string | null>(null);
  const [completedMerges, markMergeCompleted] = useReducer((count: number) => count + 1, 0);

  useLayoutEffect(() => () => {
    inFlightRef.current = null;
    lastAttemptedKey.current = null;
  }, [userId]);

  useEffect(() => {
    const snapshotKey = JSON.stringify(localIds);
    if (lastAttemptedKey.current !== snapshotKey) {
      lastAttemptedKey.current = null;
    }
    if (
      isPending || !userId || localIds.length === 0
      || inFlightRef.current || lastAttemptedKey.current === snapshotKey
    ) {
      return;
    }
    lastAttemptedKey.current = snapshotKey;
    const snapshot = [...localIds];
    inFlightRef.current = snapshot;
    // Defer the request so Strict Mode's effect cleanup can discard the first attempt.
    void Promise.resolve().then(async () => {
      if (inFlightRef.current !== snapshot) {
        return;
      }
      try {
        const result = await mergeFavorites(snapshot);
        if (inFlightRef.current !== snapshot) {
          return;
        }
        removeLocalFavorites(snapshot);
        void queryClient.invalidateQueries({ queryKey: userFavoritesQuery(userId).queryKey });
        if (result.added > 0) {
          toast(t("favoritesSynced", { count: result.added }), { id: "favorites-synced" });
        }
        if (result.skippedLimit > 0) {
          toast.error(t("favoritesLimit"), { id: "favorite-limit" });
        }
      } catch {
        // Keep local favorites intact so a transient network error never drops them.
      } finally {
        if (inFlightRef.current === snapshot) {
          inFlightRef.current = null;
          markMergeCompleted();
        }
      }
    });
  }, [isPending, userId, localIds, queryClient, t, completedMerges]);

  return null;
}
