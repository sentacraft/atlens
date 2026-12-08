"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Menu } from "@base-ui/react/menu";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  Heart,
  Info,
  Languages,
  LogIn,
  LogOut,
  Menu as MenuIcon,
  Star,
  UserRound,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { useSwitchLocale } from "@/hooks/useSwitchLocale";
import { accountUser, authClient } from "@/lib/auth-client";
import { MENU_DRAWER_ITEM_CLS, NAV_CAPSULE_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";
import { useSignInDialog } from "@/context/SignInDialogProvider";
import { useSupportDialog } from "@/context/SupportDialogProvider";
import Avatar from "@/components/auth/Avatar";
import {
  MenuDrawerSheet,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
  useMenuMode,
} from "@/components/ui/menu";
import GitHubMark from "@/components/logos/GitHubMark";
import { SITE } from "@/config/site";
import { track } from "@/lib/analytics/analytics";
import { ABOUT_PATH, GET_APP_PATH, PROFILE_PATH, profilePath } from "@/lib/url/routes";
import {
  getLocalFavoritesServerSnapshot,
  getLocalFavoritesSnapshot,
  subscribeLocalFavorites,
} from "@/lib/me/local-favorites";

function trackMenu(item: string) {
  track("nav_click", { item, place: "menu" });
}

function localeName(code: Locale) {
  return new Intl.DisplayNames([code], { type: "language" }).of(code);
}

/** The nav's one menu: the account, the language, the site's own pages, then feedback and support. */
export default function NavMenu({ showGetApp, onFeedback }: { showGetApp: boolean; onFeedback: () => void }) {
  const tNav = useTranslations("Nav");
  const { data: session } = authClient.useSession();
  const user = accountUser(session);

  return (
    <MenuRoot
      onOpenChange={(open) => {
        if (open) {
          track("nav_click", { item: "menu", place: "bar" });
        }
      }}
    >
      <MenuTrigger aria-label={tNav("menu")} className={NAV_CAPSULE_CLS}>
        <MenuIcon className="h-4 w-4 text-zinc-600" />
        {user ? (
          <Avatar name={user.name} email={user.email} image={user.image} className="h-7 w-7 text-[11px]" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100">
            <UserRound className="h-4 w-4 text-zinc-500" />
          </span>
        )}
      </MenuTrigger>
      <NavMenuPopup showGetApp={showGetApp} onFeedback={onFeedback} />
    </MenuRoot>
  );
}

function NavMenuPopup({ showGetApp, onFeedback }: { showGetApp: boolean; onFeedback: () => void }) {
  const mode = useMenuMode();

  if (mode === "drawer") {
    return <NavMenuDrawer showGetApp={showGetApp} onFeedback={onFeedback} />;
  }
  return (
    <MenuPopup className="w-64">
      <NavMenuItems showGetApp={showGetApp} onFeedback={onFeedback} languageRow={<LanguageToggle />} />
    </MenuPopup>
  );
}

function NavMenuItems({
  showGetApp,
  onFeedback,
  languageRow,
}: {
  showGetApp: boolean;
  onFeedback: () => void;
  languageRow: ReactNode;
}) {
  const tNav = useTranslations("Nav");
  const t = useTranslations("Auth");
  const { data: session } = authClient.useSession();
  const openSignIn = useSignInDialog();
  const openSupport = useSupportDialog();
  const user = accountUser(session);
  const localFavoritesCount = useSyncExternalStore(
    subscribeLocalFavorites,
    getLocalFavoritesSnapshot,
    getLocalFavoritesServerSnapshot,
  ).length;

  return (
    <>
      {user ? (
        <>
          <div className="flex items-center gap-3 px-5 py-3 sm:px-4">
            <Avatar name={user.name} email={user.email} image={user.image} className="h-9 w-9 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-zinc-900">{user.name || t("account")}</p>
              <p className="truncate text-xs text-zinc-500">{user.email}</p>
            </div>
          </div>
          <MenuItem render={<Link href={PROFILE_PATH} />} onClick={() => trackMenu("profile")}>
            <UserRound className="h-4 w-4 shrink-0" />
            {t("profile")}
          </MenuItem>
          <MenuSeparator />
        </>
      ) : (
        <>
          <MenuItem
            onClick={() => {
              trackMenu("sign_in");
              openSignIn("account_menu");
            }}
            className="items-start"
          >
            <LogIn className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-zinc-900">{t("login")}</span>
              <span className="text-xs text-zinc-500">{tNav("signInHint")}</span>
            </span>
          </MenuItem>
          {localFavoritesCount > 0 && (
            <MenuItem render={<Link href={profilePath("favorites")} />} onClick={() => trackMenu("favorites")} className="justify-between">
              <span className="flex items-center gap-2.5">
                <Star className="h-4 w-4 shrink-0" />
                {tNav("myFavorites")}
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 tabular-nums">
                {localFavoritesCount}
              </span>
            </MenuItem>
          )}
          <MenuSeparator />
        </>
      )}
      {languageRow}
      <MenuSeparator />
      <MenuItem render={<Link href={ABOUT_PATH} />} onClick={() => trackMenu("about")}>
        <Info className="h-4 w-4 shrink-0" />
        {tNav("about")}
      </MenuItem>
      {showGetApp && (
        <MenuItem render={<Link href={GET_APP_PATH} />} onClick={() => trackMenu("get_app")}>
          <Download className="h-4 w-4 shrink-0" />
          {tNav("getApp")}
        </MenuItem>
      )}
      <MenuItem
        render={<a href={SITE.repoUrl} target="_blank" rel="noopener noreferrer" />}
        onClick={() => trackMenu("github")}
        className="sm:hidden"
      >
        <GitHubMark size={16} className="shrink-0" />
        GitHub
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        onClick={() => {
          trackMenu("feedback");
          onFeedback();
        }}
      >
        <Flag className="h-4 w-4 shrink-0" />
        {tNav("feedback")}
      </MenuItem>
      <MenuItem
        onClick={() => {
          trackMenu("support");
          openSupport("menu");
        }}
      >
        <Heart className="h-4 w-4 shrink-0" />
        {tNav("support")}
      </MenuItem>
      {user && (
        <>
          <MenuSeparator />
          <MenuItem
            onClick={() => {
              trackMenu("sign_out");
              void authClient.signOut();
            }}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {t("logout")}
          </MenuItem>
        </>
      )}
    </>
  );
}

function LanguageToggle() {
  const tNav = useTranslations("Nav");
  const locale = useLocale() as Locale;
  const switchLocale = useSwitchLocale();

  return (
    <div className="flex items-center justify-between gap-2.5 py-1.5 pr-3 pl-4 text-sm text-zinc-600">
      <span className="flex items-center gap-2.5">
        <Languages className="h-4 w-4 shrink-0" />
        {tNav("language")}
      </span>
      <Menu.RadioGroup
        value={locale}
        onValueChange={(next: Locale) => {
          track("nav_click", { item: "language", place: "menu" });
          switchLocale(next);
        }}
        aria-label={tNav("language")}
        className="flex rounded-lg bg-zinc-100 p-0.5"
      >
        {routing.locales.map((code) => (
          <Menu.RadioItem
            key={code}
            value={code}
            closeOnClick
            lang={code}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-xs font-medium outline-none transition-colors sm:py-1",
              "data-[checked]:bg-white data-[checked]:text-zinc-900 data-[checked]:shadow-sm",
              "data-[unchecked]:text-zinc-500 data-[unchecked]:data-[highlighted]:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400",
            )}
          >
            {localeName(code)}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
    </div>
  );
}

type View = "main" | "language";

const SLIDE_VARIANTS: Variants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%" }),
  center: { x: 0 },
  exit: (direction: number) => ({ x: direction > 0 ? "-100%" : "100%" }),
};

const VIEW_TRANSITION_SECONDS = 0.22;

function useMeasuredHeight() {
  const [height, setHeight] = useState<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const target = useRef<HTMLElement | null>(null);

  const measure = useCallback((element: HTMLElement | null) => {
    // A view that is sliding out unmounts after the one replacing it is already observed.
    if (!element) {
      return;
    }
    observer.current ??= new ResizeObserver(() => {
      if (target.current) {
        setHeight(target.current.offsetHeight);
      }
    });
    if (target.current) {
      observer.current.unobserve(target.current);
    }
    target.current = element;
    observer.current.observe(element);
    setHeight(element.offsetHeight);
  }, []);

  useEffect(() => () => observer.current?.disconnect(), []);

  return [height, measure] as const;
}

function NavMenuDrawer({ showGetApp, onFeedback }: { showGetApp: boolean; onFeedback: () => void }) {
  const tNav = useTranslations("Nav");

  return (
    <MenuDrawerSheet label={tNav("menu")}>
      <NavMenuViews showGetApp={showGetApp} onFeedback={onFeedback} />
    </MenuDrawerSheet>
  );
}

/** The main view and the language view, one sliding over the other. The sheet's content unmounts on close, so it opens on the main view each time. */
function NavMenuViews({ showGetApp, onFeedback }: { showGetApp: boolean; onFeedback: () => void }) {
  const tNav = useTranslations("Nav");
  const reduceMotion = useReducedMotion();
  const [view, setView] = useState<View>("main");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [height, measure] = useMeasuredHeight();
  const [measured, setMeasured] = useState(false);
  const languageRow = useRef<HTMLButtonElement>(null);
  const cameFromLanguage = useRef(false);

  useEffect(() => {
    if (height !== null) {
      setMeasured(true);
    }
  }, [height]);

  useEffect(() => {
    if (view === "main" && cameFromLanguage.current) {
      languageRow.current?.focus({ preventScroll: true });
    }
  }, [view]);

  function go(next: View) {
    cameFromLanguage.current = view === "language";
    setDirection(next === "language" ? 1 : -1);
    setView(next);
  }

  const duration = reduceMotion ? 0 : VIEW_TRANSITION_SECONDS;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <motion.div
        initial={false}
        animate={{ height: height ?? "auto" }}
        transition={{ duration: measured ? duration : 0, ease: "easeOut" }}
        className="relative overflow-hidden"
      >
        <AnimatePresence initial={false} custom={direction}>
          <motion.div
            key={view}
            ref={measure}
            custom={direction}
            variants={SLIDE_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration, ease: "easeOut" }}
            className="absolute inset-x-0 top-0"
          >
            {view === "main" ? (
              <div role="menu" aria-label={tNav("menu")}>
                <NavMenuItems
                  showGetApp={showGetApp}
                  onFeedback={onFeedback}
                  languageRow={<LanguageDrillRow buttonRef={languageRow} onOpen={() => go("language")} />}
                />
              </div>
            ) : (
              <LanguageView onBack={() => go("main")} />
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function LanguageDrillRow({ buttonRef, onOpen }: { buttonRef: RefObject<HTMLButtonElement | null>; onOpen: () => void }) {
  const tNav = useTranslations("Nav");
  const locale = useLocale() as Locale;

  return (
    <button
      ref={buttonRef}
      type="button"
      role="menuitem"
      aria-haspopup="menu"
      onClick={onOpen}
      className={cn(MENU_DRAWER_ITEM_CLS, "justify-between")}
    >
      <span className="flex items-center gap-2.5">
        <Languages className="h-4 w-4 shrink-0" />
        {tNav("language")}
      </span>
      <span className="flex items-center gap-1 text-zinc-500">
        <span lang={locale}>{localeName(locale)}</span>
        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
      </span>
    </button>
  );
}

function LanguageView({ onBack }: { onBack: () => void }) {
  const tNav = useTranslations("Nav");
  const locale = useLocale() as Locale;
  const switchLocale = useSwitchLocale();
  const back = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className="relative flex h-11 items-center border-b border-zinc-200 px-3">
        <button
          ref={back}
          type="button"
          onClick={onBack}
          className="flex h-9 items-center gap-0.5 rounded-lg pr-2 pl-1 text-[15px] text-zinc-600 outline-none transition-colors hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400"
        >
          <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
          {tNav("back")}
        </button>
        <h2 className="pointer-events-none absolute inset-x-0 text-center text-[15px] font-semibold text-zinc-900">
          {tNav("language")}
        </h2>
      </div>
      <div role="menu" aria-label={tNav("language")}>
        <MenuRadioGroup
          value={locale}
          onValueChange={(next) => {
            track("nav_click", { item: "language", place: "menu" });
            switchLocale(next);
          }}
          aria-label={tNav("language")}
        >
          {routing.locales.map((code) => (
            <MenuRadioItem key={code} value={code} className="min-h-[50px]">
              <span lang={code}>{localeName(code)}</span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </div>
    </>
  );
}
