"use client";

import { useTranslations } from "next-intl";
import { MotionConfig, motion } from "motion/react";
import { Aperture, ChartColumn, LayoutGrid, UserRound } from "lucide-react";
import { Link } from "@/i18n/navigation";
import AiTag from "@/components/iris/AiTag";
import { Z } from "@/config/ui";
import { useIris } from "@/context/IrisPanelProvider";
import { useNavLinks } from "@/hooks/useNavLinks";
import { track } from "@/lib/analytics/analytics";
import { spring } from "@/lib/animation";
import { PROFILE_PATH } from "@/lib/url/routes";
import { cn } from "@/lib/utils";

function itemCls(current: boolean) {
  return cn(
    "relative flex flex-col items-center justify-center gap-1 text-[11px] leading-none transition-[color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100",
    current ? "font-semibold text-zinc-900" : "font-medium text-zinc-500 hover:text-zinc-900",
  );
}

function ActiveTabPill() {
  return (
    <motion.span
      layoutId="tab-bar-pill"
      transition={spring.snappy}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-1.5 inset-y-1.5 rounded-xl bg-zinc-900/[0.06]"
    />
  );
}

function trackTab(item: string) {
  track("nav_click", { item, place: "tab_bar" });
}

/** The site's sections on phones, fixed to the bottom below the sm breakpoint; `--tab-bar-height` is its height. */
export default function TabBar() {
  const t = useTranslations("Nav");
  const { section, browseHref, chartsHref } = useNavLinks();
  const { openIris, closeIris, irisShown } = useIris();
  const lensesActive = section === "lenses" && !irisShown;
  const chartsActive = section === "charts" && !irisShown;
  const irisCurrent = irisShown || section === "iris";
  const meActive = section === "me" && !irisShown;

  // Iris covers the page; its section's tab closes it, where following the link would go nowhere.
  function onSectionClick(event: React.MouseEvent, item: string, current: boolean) {
    trackTab(item);
    if (irisShown && current) {
      event.preventDefault();
      closeIris();
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <nav
        aria-label={t("tabBar")}
        className={cn(
          "fixed inset-x-0 bottom-0 grid h-[var(--tab-bar-height)] in-data-keyboard:hidden grid-cols-4 border-t border-zinc-200 bg-white pb-[var(--safe-inset-bottom)] sm:hidden",
          Z.shell,
        )}
      >
        <Link
          href={browseHref}
          aria-current={lensesActive ? "page" : undefined}
          onClick={(event) => onSectionClick(event, "lenses", section === "lenses")}
          className={itemCls(lensesActive)}
        >
          {lensesActive ? <ActiveTabPill /> : null}
          <LayoutGrid className="relative z-10 size-5" strokeWidth={lensesActive ? 2.25 : 1.9} aria-hidden="true" />
          <span className="relative z-10">{t("lenses")}</span>
        </Link>
        <Link
          href={chartsHref}
          aria-current={chartsActive ? "page" : undefined}
          onClick={(event) => onSectionClick(event, "charts", section === "charts")}
          className={itemCls(chartsActive)}
        >
          {chartsActive ? <ActiveTabPill /> : null}
          <ChartColumn className="relative z-10 size-5" strokeWidth={chartsActive ? 2.25 : 1.9} aria-hidden="true" />
          <span className="relative z-10">{t("charts")}</span>
        </Link>
        <button
          type="button"
          aria-pressed={irisShown}
          onClick={() => {
            trackTab("iris");
            if (irisShown) {
              closeIris();
            } else {
              openIris({ from: "tab_bar" });
            }
          }}
          className={itemCls(irisCurrent)}
        >
          {irisCurrent ? <ActiveTabPill /> : null}
          <Aperture className="relative z-10 size-5" strokeWidth={irisCurrent ? 2.25 : 1.9} aria-hidden="true" />
          <span className="relative z-10">{t("askIris")}</span>
          <AiTag
            className={cn(
              "absolute top-[7px] left-[calc(50%+0.75rem)] z-10",
              irisCurrent ? "bg-white ring-1 ring-zinc-200/80" : "ring-2 ring-white",
            )}
          />
        </button>
        <Link
          href={PROFILE_PATH}
          aria-current={meActive ? "page" : undefined}
          onClick={(event) => onSectionClick(event, "profile", section === "me")}
          className={itemCls(meActive)}
        >
          {meActive ? <ActiveTabPill /> : null}
          <UserRound className="relative z-10 size-5" strokeWidth={meActive ? 2.25 : 1.9} aria-hidden="true" />
          <span className="relative z-10">{t("me")}</span>
        </Link>
      </nav>
    </MotionConfig>
  );
}
