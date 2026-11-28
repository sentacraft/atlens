"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { routing, type Locale } from "@/i18n/routing";
import { accountUser, authClient } from "@/lib/auth-client";
import { linkedProvidersQuery, updateDisplayName } from "@/lib/me/account-client";
import { userFavoritesQuery } from "@/lib/me/favorites-client";
import {
  getLocalFavoritesServerSnapshot,
  getLocalFavoritesSnapshot,
  subscribeLocalFavorites,
} from "@/lib/me/local-favorites";
import { userGearQuery } from "@/lib/me/gear-client";
import { useSwitchLocale } from "@/hooks/useSwitchLocale";
import { patchUserSettings, userSettingsQuery } from "@/lib/me/settings-client";
import { DEFAULT_USER_SETTINGS, type UserSettings, type UserSettingsPatch } from "@/lib/me/settings-schema";
import type { LensSummary } from "@/lib/lens/data";
import type { Mount } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  ACTION_OUTLINE_CLS,
  ACTION_PRIMARY_CLS,
  ICON_NAV_BTN_CLS,
  PAGE_GUTTER_CLS,
  SIDE_NAV_ITEM_ACTIVE_CLS,
  SIDE_NAV_ITEM_CLS,
  SIDE_NAV_ITEM_IDLE_CLS,
} from "@/config/ui-tokens";
import { useMountPreference } from "@/context/MountPreferenceProvider";
import { useSignInDialog } from "@/context/SignInDialogProvider";
import SignInBenefits from "@/components/auth/SignInBenefits";
import FreeNote from "@/components/auth/FreeNote";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import SectionChipRow from "@/components/nav/SectionChipRow";
import AvatarEditor from "@/components/me/AvatarEditor";
import DeleteAccountDialog from "@/components/auth/DeleteAccountDialog";
import FavoritesSection from "@/components/me/FavoritesSection";
import GearSection from "@/components/me/GearSection";
import SegmentedControl from "@/components/ui/segmented-control";

const SECTIONS = ["gear", "favorites", "settings", "account"] as const;
type SectionId = (typeof SECTIONS)[number];

const SECTION_TITLE_KEY = {
  gear: "gearTitle",
  favorites: "favoritesTitle",
  settings: "settingsTitle",
  account: "accountTitle",
} as const satisfies Record<SectionId, string>;

const SECTION_CLS = "flex scroll-mt-[calc(var(--nav-height)+72px)] flex-col gap-4 md:scroll-mt-[calc(var(--nav-height)+24px)] md:gap-5";
const SECTION_TITLE_CLS = "font-heading text-xl font-bold text-zinc-900";
const SECTION_SUB_CLS = "mt-0.5 text-[13px] leading-5 text-zinc-500 md:mt-1";

/** `compareBar` shows when favorites are rendered (signed-in users, or guests with local favorites). */
export default function ProfilePage({ lenses, compareBar }: { lenses: LensSummary[]; compareBar: ReactNode }) {
  const { data: session, isPending } = authClient.useSession();
  const [hydrated, setHydrated] = useState(false);
  const localIds = useSyncExternalStore(
    subscribeLocalFavorites,
    getLocalFavoritesSnapshot,
    getLocalFavoritesServerSnapshot,
  );
  useEffect(() => setHydrated(true), []);

  if (!hydrated || isPending) {
    return <div className="min-h-[calc(var(--app-height)*0.6)]" aria-busy="true" />;
  }
  const user = accountUser(session);
  if (!user) {
    if (localIds.length === 0) {
      return <SignInPrompt />;
    }
    return (
      <>
        <GuestFavoritesProfile lenses={lenses} localCount={localIds.length} />
        {compareBar}
      </>
    );
  }
  return (
    <>
      <Profile user={user} lenses={lenses} />
      {compareBar}
    </>
  );
}

function GuestFavoritesProfile({ lenses, localCount }: { lenses: LensSummary[]; localCount: number }) {
  const t = useTranslations("Profile");
  const openSignIn = useSignInDialog();
  return (
    <div
      className={`mx-auto flex w-full max-w-[960px] flex-col gap-5 pt-6 pb-[max(3rem,calc(var(--compare-bar-height,0px)+2rem))] md:pt-10 md:pb-[max(4rem,calc(var(--compare-bar-height,0px)+2rem))] ${PAGE_GUTTER_CLS}`}
    >
      <section id="favorites" className={SECTION_CLS}>
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-heading text-2xl font-bold text-zinc-900">{t("favoritesTitle")}</h1>
          <span className="text-[13px] text-zinc-500">{t("localFavoritesCount", { count: localCount })}</span>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-[13px] leading-5 text-zinc-600">{t("localFavoritesNotice")}</p>
          <button
            type="button"
            onClick={() => openSignIn("favorite")}
            className={cn(ACTION_PRIMARY_CLS, "h-9 shrink-0 self-start rounded-lg px-4 text-[13px] font-medium sm:self-auto")}
          >
            {t("signInToSave")}
          </button>
        </div>
        <FavoritesSection id="favorites-list" className="flex flex-col gap-4 md:gap-5" lenses={lenses} heading={() => null} />
      </section>
    </div>
  );
}

function SignInPrompt() {
  const t = useTranslations("Profile");
  const openSignIn = useSignInDialog();
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 px-5 py-24">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold text-zinc-900">{t("signInTitle")}</h1>
        <FreeNote />
      </div>
      <SignInBenefits source="profile" className="text-sm" />
      <button
        type="button"
        onClick={() => openSignIn("profile")}
        className={cn(ACTION_PRIMARY_CLS, "mt-2 h-10 self-start rounded-lg px-6 text-sm font-medium")}
      >
        {t("signIn")}
      </button>
    </div>
  );
}

interface ProfileUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

function Profile({ user, lenses }: { user: ProfileUser; lenses: LensSummary[] }) {
  const t = useTranslations("Profile");
  const { activeId: active, scrollTo } = useScrollSpy(SECTIONS);
  const gearFetched = useQuery(userGearQuery(user.id)).isFetched;
  const favoritesFetched = useQuery(userFavoritesQuery(user.id)).isFetched;
  const hashHandled = useRef(false);

  // The sections render after the session and their data load, so the browser's own jump to
  // the URL hash happens too early; scroll once the lists above the target have their height.
  useEffect(() => {
    if (hashHandled.current || !gearFetched || !favoritesFetched) {
      return;
    }
    hashHandled.current = true;
    const target = SECTIONS.find((id) => `#${id}` === window.location.hash);
    if (target) {
      scrollTo(target);
    }
  }, [gearFetched, favoritesFetched, scrollTo]);

  return (
    <div className={`mx-auto flex w-full max-w-[1040px] gap-12 pt-6 pb-[max(3rem,calc(var(--compare-bar-height,0px)+2rem))] md:pt-10 md:pb-[max(4rem,calc(var(--compare-bar-height,0px)+2rem))] ${PAGE_GUTTER_CLS}`}>
      <nav
        aria-label={t("sectionsLabel")}
        className="sticky top-[calc(var(--nav-height)+40px)] mt-[104px] hidden w-[168px] shrink-0 flex-col gap-0.5 self-start md:flex"
      >
        {SECTIONS.map((id) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => {
              event.preventDefault();
              scrollTo(id);
            }}
            aria-current={active === id ? "true" : undefined}
            className={cn(SIDE_NAV_ITEM_CLS, active === id ? SIDE_NAV_ITEM_ACTIVE_CLS : SIDE_NAV_ITEM_IDLE_CLS)}
          >
            {t(SECTION_TITLE_KEY[id])}
          </a>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-10 md:gap-12">
        <ProfileHeader user={user} />

        <SectionChipRow
          ariaLabel={t("sectionsLabel")}
          items={SECTIONS.map((id) => ({ id, label: t(SECTION_TITLE_KEY[id]) }))}
          activeId={active}
          onSelect={(id) => id && scrollTo(id)}
          className="-mx-5 -mt-4 px-5 md:hidden"
        />

        <GearSection
          id="gear"
          className={SECTION_CLS}
          userId={user.id}
          lenses={lenses}
          heading={<SectionHeading id="gear" />}
        />
        <FavoritesSection
          id="favorites"
          className={SECTION_CLS}
          lenses={lenses}
          heading={(count) => (
            <SectionHeading id="favorites" subtitle={count ? t("favoritesCount", { count }) : undefined} />
          )}
        />
        <SettingsSection userId={user.id} />
        <AccountSection email={user.email} />
      </div>
    </div>
  );
}

function ProfileHeader({ user }: { user: ProfileUser }) {
  const t = useTranslations("Profile");
  const { data: providers } = useQuery(linkedProvidersQuery(user.id));
  const [editing, setEditing] = useState(false);
  const signedInWith = providers?.includes("google")
    ? t("signedInWithGoogle")
    : providers?.includes("github")
      ? t("signedInWithGithub")
      : t("signedInWithEmail");

  return (
    <section className="flex items-center gap-3.5 md:gap-5">
      <AvatarEditor
        name={user.name}
        email={user.email}
        image={user.image}
        className="h-14 w-14 text-[22px] md:h-16 md:w-16 md:text-2xl"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {editing ? (
          <NameForm initialName={user.name} onDone={() => setEditing(false)} />
        ) : (
          <div className="flex items-center gap-1 md:gap-1.5">
            <h1
              className={cn(
                "truncate font-heading text-2xl font-bold md:text-[28px] md:leading-9",
                user.name ? "text-zinc-900" : "text-zinc-400",
              )}
            >
              {user.name || t("nameUnset")}
            </h1>
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={t("editName")}
              className={cn(ICON_NAV_BTN_CLS, "h-11 w-11 md:h-[30px] md:w-[30px]")}
            >
              <Pencil className="h-4 w-4" />
            </button>
          </div>
        )}
        <p className="truncate text-[13px] text-zinc-500 md:text-sm">
          {user.email}
          {providers && ` · ${signedInWith}`}
        </p>
      </div>
    </section>
  );
}

function NameForm({ initialName, onDone }: { initialName: string; onDone: () => void }) {
  const t = useTranslations("Profile");
  const [name, setName] = useState(initialName);
  const save = useMutation({
    mutationFn: updateDisplayName,
    onSuccess: onDone,
    onError: () => toast.error(t("saveError")),
  });
  const trimmed = name.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmed === initialName) {
      onDone();
      return;
    }
    save.mutate(trimmed);
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onDone();
          }
        }}
        aria-label={t("nameLabel")}
        placeholder={t("namePlaceholder")}
        maxLength={60}
        autoFocus
        className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 outline-none focus:border-zinc-500 md:max-w-xs"
      />
      <button
        type="submit"
        disabled={!trimmed || save.isPending}
        className={cn(ACTION_PRIMARY_CLS, "h-10 rounded-lg px-4 text-sm font-medium")}
      >
        {save.isPending ? t("saving") : t("save")}
      </button>
      <button
        type="button"
        onClick={onDone}
        className="h-10 rounded-lg px-3 text-sm text-zinc-600 transition-colors hover:bg-zinc-100"
      >
        {t("cancel")}
      </button>
    </form>
  );
}

function SectionHeading({ id, subtitle }: { id: SectionId; subtitle?: string }) {
  const t = useTranslations("Profile");
  return (
    <div>
      <h2 className={SECTION_TITLE_CLS}>{t(SECTION_TITLE_KEY[id])}</h2>
      {subtitle && <p className={SECTION_SUB_CLS}>{subtitle}</p>}
    </div>
  );
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-6 md:border-b md:border-zinc-100 md:px-5 md:py-4 md:last:border-b-0">
      <div className="text-sm font-medium text-zinc-900">{label}</div>
      {children}
    </div>
  );
}

function SettingsSection({ userId }: { userId: string }) {
  const t = useTranslations("Profile");
  const m = useTranslations("MountSwitcher");
  const locale = useLocale() as Locale;
  const queryClient = useQueryClient();
  const { setPreference } = useMountPreference();
  const query = userSettingsQuery(userId);
  const { data: settings } = useQuery(query);
  const switchLocale = useSwitchLocale(settings?.locale);

  const save = useMutation({
    mutationFn: patchUserSettings,
    onMutate: async (patch: UserSettingsPatch) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey });
      const previous = queryClient.getQueryData<UserSettings>(query.queryKey);
      if (previous) {
        queryClient.setQueryData<UserSettings>(query.queryKey, { ...previous, ...patch });
      }
      return { previous };
    },
    onError: (_error, patch, context) => {
      if (context?.previous) {
        queryClient.setQueryData(query.queryKey, context.previous);
        if (patch.defaultMount) {
          setPreference(context.previous.defaultMount);
        }
      }
      toast.error(t("saveError"));
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(query.queryKey, saved);
    },
  });

  function changeMount(defaultMount: Mount) {
    setPreference(defaultMount);
    save.mutate({ defaultMount });
  }

  return (
    <section id="settings" className={SECTION_CLS}>
      <SectionHeading id="settings" subtitle={t("settingsSubtitle")} />
      <div className="flex flex-col gap-4 md:gap-0 md:rounded-2xl md:border md:border-zinc-200">
        <SettingRow label={t("languageLabel")}>
          <SegmentedControl<Locale>
            ariaLabel={t("languageLabel")}
            value={settings?.locale ?? locale}
            options={routing.locales.map((code) => ({
              value: code,
              label: { default: new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code },
            }))}
            onChange={switchLocale}
            disabled={!settings}
            layout="equal"
          />
        </SettingRow>
        <SettingRow label={t("mountLabel")}>
          <SegmentedControl<Mount>
            ariaLabel={t("mountLabel")}
            value={settings?.defaultMount ?? DEFAULT_USER_SETTINGS.defaultMount}
            options={[
              { value: "X", label: { default: m("x") } },
              { value: "G", label: { default: m("gfx") } },
            ]}
            onChange={changeMount}
            disabled={!settings}
            layout="equal"
          />
        </SettingRow>
      </div>
    </section>
  );
}

function AccountSection({ email }: { email: string }) {
  const t = useTranslations("Profile");
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <section id="account" className={SECTION_CLS}>
      <SectionHeading id="account" />
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6 md:rounded-2xl md:border md:border-zinc-200 md:px-5 md:py-4">
        <div>
          <div className="hidden text-sm font-medium text-zinc-900 md:block">{t("deleteLabel")}</div>
          <p className="text-[13px] leading-5 text-zinc-500 md:text-xs">{t("deleteHint")}</p>
        </div>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className={cn(
            ACTION_OUTLINE_CLS,
            "h-11 shrink-0 justify-center text-red-600 md:h-9",
          )}
        >
          {t("deleteLabel")}
        </button>
      </div>
      <DeleteAccountDialog email={email} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </section>
  );
}
