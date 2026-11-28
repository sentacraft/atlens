"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { accountUser, authClient } from "@/lib/auth-client";
import {
  addFavorite,
  FavoritesRequestError,
  removeFavorite,
  userFavoritesQuery,
} from "@/lib/me/favorites-client";
import {
  addLocalFavorite,
  getLocalFavoritesServerSnapshot,
  getLocalFavoritesSnapshot,
  removeLocalFavorite,
  subscribeLocalFavorites,
} from "@/lib/me/local-favorites";
import { useRouter } from "@/i18n/navigation";
import { profilePath } from "@/lib/url/routes";

const EMPTY_FAVORITES: string[] = [];

/** Favorite lens ids (newest first) from the account when signed in or localStorage for guests. */
export function useFavorites() {
  const t = useTranslations("LensActions");
  const tProfile = useTranslations("Profile");
  const { data: session } = authClient.useSession();
  const user = accountUser(session);
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = userFavoritesQuery(user?.id ?? "");
  const mutationKey = query.queryKey;
  const { data: accountIds, isPending, isError, isFetching, refetch } = useQuery({ ...query, enabled: Boolean(user) });
  const localIds = useSyncExternalStore(
    subscribeLocalFavorites,
    getLocalFavoritesSnapshot,
    getLocalFavoritesServerSnapshot,
  );
  const lensIds = user ? accountIds ?? EMPTY_FAVORITES : localIds;
  const ids = useMemo(() => new Set(lensIds), [lensIds]);

  const mutation = useMutation({
    mutationKey,
    mutationFn: ({ lensId, favorite }: { lensId: string; favorite: boolean }) =>
      favorite ? addFavorite(lensId) : removeFavorite(lensId),
    onMutate: async ({ lensId, favorite }) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey });
      const previousList = queryClient.getQueryData<string[]>(query.queryKey) ?? [];
      const wasFavorite = previousList.includes(lensId);
      if (wasFavorite !== favorite) {
        queryClient.setQueryData(query.queryKey, favorite
          ? [lensId, ...previousList]
          : previousList.filter((id) => id !== lensId));
      }
      return { lensId, favorite, wasFavorite };
    },
    onError: (error, _variables, context) => {
      if (context && context.wasFavorite !== context.favorite) {
        const { lensId, wasFavorite } = context;
        queryClient.setQueryData<string[]>(query.queryKey, (list = []) => {
          if (list.includes(lensId) === wasFavorite) {
            return list;
          }
          return wasFavorite ? [lensId, ...list] : list.filter((id) => id !== lensId);
        });
      }
      if (error instanceof FavoritesRequestError && error.code === "favorites_limit_reached") {
        toast.error(t("favoritesLimit"), {
          id: "favorite-limit",
          action: { label: t("viewFavorites"), onClick: () => router.push(profilePath("favorites")) },
        });
      } else {
        toast.error(tProfile("saveError"));
      }
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        return queryClient.invalidateQueries({ queryKey: query.queryKey });
      }
    },
  });

  function showAddedToast(lensId: string, key: "favoriteAdded" | "favoriteAddedLocal") {
    toast(t(key), {
      id: `favorite-${lensId}`,
      action: { label: t("viewFavorites"), onClick: () => router.push(profilePath("favorites")) },
    });
  }

  function showLimitToast() {
    toast.error(t("favoritesLimit"), {
      id: "favorite-limit",
      action: { label: t("viewFavorites"), onClick: () => router.push(profilePath("favorites")) },
    });
  }

  function toggleGuest(lensId: string) {
    const favorite = !ids.has(lensId);
    if (!favorite) {
      removeLocalFavorite(lensId);
      toast(t("favoriteRemoved"), {
        id: `favorite-${lensId}`,
        action: {
          label: t("undo"),
          onClick: () => {
            const added = addLocalFavorite(lensId);
            if (!added.ok) {
              if (added.reason === "limit") {
                showLimitToast();
              } else {
                toast.error(tProfile("saveError"));
              }
            }
          },
        },
      });
      return;
    }
    const result = addLocalFavorite(lensId);
    if (!result.ok) {
      if (result.reason === "limit") {
        showLimitToast();
      } else {
        toast.error(tProfile("saveError"));
      }
      return;
    }
    showAddedToast(lensId, "favoriteAddedLocal");
  }

  function toggle(lensId: string) {
    if (!user) {
      toggleGuest(lensId);
      return;
    }
    const currentIds = queryClient.getQueryData<string[]>(query.queryKey);
    if (!currentIds) {
      return;
    }
    const favorite = !currentIds.includes(lensId);
    mutation.mutate({ lensId, favorite });
    if (favorite) {
      showAddedToast(lensId, "favoriteAdded");
    } else {
      toast(t("favoriteRemoved"), {
        id: `favorite-${lensId}`,
        action: { label: t("undo"), onClick: () => mutation.mutate({ lensId, favorite: true }) },
      });
    }
  }

  return {
    lensIds,
    isPending: Boolean(user) && isPending,
    isError: Boolean(user) && isError,
    isFetching: Boolean(user) && isFetching,
    refetch,
    isFavorite: (lensId: string) => user && !accountIds ? undefined : ids.has(lensId),
    toggle,
  };
}
