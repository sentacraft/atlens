export const PAGE_GUTTER_CLS = "px-5 sm:px-8 lg:px-12";

/** Room between the nav and a section's tab row (SectionTabs), the same in every section. */
export const SECTION_TOP_CLS = "pt-6 sm:pt-8";

export const LENS_INDEX_SHELL_CLS = `mx-auto w-full max-w-7xl ${PAGE_GUTTER_CLS}`;

/** A page under the browse layout: the bottom padding clears the compare bar when it shows. */
export const BROWSE_PAGE_MAIN_CLS = `relative mx-auto max-w-6xl py-8 pb-[max(10rem,calc(var(--compare-bar-height,0px)+8rem))] ${PAGE_GUTTER_CLS}`;

// 72px is three of the widest gap (xl:gap-6): the min track never exceeds a quarter row, capping the grid at 4 columns.
export const LENS_GRID_CLS =
  "grid grid-cols-1 gap-4 xs:grid-cols-[repeat(auto-fill,minmax(max(208px,calc((100%_-_72px)/4)),1fr))] md:gap-5 xl:gap-6";

/** A grey block standing in for content that is still loading; the caller sets its size and radius. */
export const SKELETON_CLS = "animate-pulse bg-zinc-100";

export const ACTION_PRIMARY_CLS =
  "bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors";

/** The quiet button beside a main action: Cancel, Skip, Not now. */
export const ACTION_QUIET_CLS =
  "h-9 rounded-lg px-3 text-sm text-zinc-600 transition-colors hover:bg-zinc-100";

export const ACTION_OUTLINE_CLS =
  "inline-flex h-10 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50";

/**
 * An equal-width button in a row of a lens panel's actions (lens page, chart sheet): 44px tall on
 * phones. Inside a container under 300px wide (a 320px screen) it drops its icon to fit "Mark as owned".
 */
export const PANEL_ACTION_CLS = `${ACTION_OUTLINE_CLS} min-w-0 justify-center whitespace-nowrap max-sm:h-11 @max-[300px]:px-2 @max-[300px]:[&>svg]:hidden`;

export const ACTION_ESCAPE_CLS =
  "group inline-flex h-12 items-center gap-2.5 border border-zinc-900 bg-white pl-5 pr-4 text-sm font-medium text-zinc-900 " +
  "transition-colors duration-150 hover:bg-zinc-900 hover:text-white active:bg-zinc-800 " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900";

/** A segmented control: the track, each tab, and its sliding active pill (Base UI Tabs). */
export const SEGMENTED_LIST_CLS = "relative z-0 flex gap-1 rounded-xl bg-zinc-100 p-1";
export const SEGMENTED_TAB_CLS =
  "relative z-10 flex-1 rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900 " +
  "data-[active]:text-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 cursor-pointer";
export const SEGMENTED_INDICATOR_CLS =
  "pointer-events-none absolute top-(--active-tab-top) left-0 z-0 h-(--active-tab-height) w-(--active-tab-width) " +
  "translate-x-(--active-tab-left) rounded-lg bg-white shadow-sm " +
  "transition-[translate,width] duration-200 ease-out motion-reduce:transition-none";

export const PAGE_SECTION_CLS = "border-t border-zinc-200 pt-6";

export const SECTION_HEADING_CLS = "text-base font-semibold text-zinc-900";

/** A heading for one block inside a section that has its own SECTION_HEADING_CLS title. */
export const SUBSECTION_HEADING_CLS = "text-sm font-semibold text-zinc-700";

/** A long page's own section heading, such as a brand page's chapters or a weight tier. */
export const PAGE_SECTION_HEADING_CLS = "font-heading text-xl font-bold text-zinc-900 md:text-2xl";

export const COMPARE_CHIP_CLS =
  "inline-flex h-8 items-center gap-1 rounded-full border text-xs font-medium transition-colors";

export const COMPARE_CHIP_STATE_CLS = {
  selected: `${ACTION_PRIMARY_CLS} border-transparent`,
  full: "border-zinc-200 bg-white text-zinc-400",
  idle: "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50",
} as const;

export const REPLY_ACTION_PILL_CLS =
  `inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap no-underline transition-colors ${COMPARE_CHIP_STATE_CLS.idle} text-zinc-900`;

export const REVIEW_SEARCH_PILL_CLS =
  `inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2 font-medium whitespace-nowrap transition-colors hover:text-zinc-900 ${COMPARE_CHIP_STATE_CLS.idle}`;

export const CARD_SELECTED_BORDER_CLS =
  "border-zinc-900 ring-1 ring-zinc-900 shadow-lg shadow-zinc-900/10";

export const LIST_ITEM_ACTIVE_CLS =
  "border-zinc-200 bg-zinc-50/80";

export const ACTIVE_DOT_CLS = "bg-zinc-900";

export const SEARCH_TRIGGER_CLS =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950";

export const PILL_CLS =
  "inline-flex h-9 items-center rounded-full border border-transparent bg-zinc-50 px-3.5 text-[12px] font-medium text-zinc-700 shadow-sm shadow-zinc-950/[0.02] transition-all duration-200 hover:border-zinc-200 hover:bg-zinc-100 hover:text-zinc-900";
export const PILL_ALL_ACTIVE_CLS =
  "inline-flex h-9 items-center rounded-full border border-transparent bg-zinc-200 px-3.5 text-[12px] font-semibold text-zinc-900 shadow-sm shadow-zinc-950/[0.02] transition-all duration-200 hover:border-zinc-200 hover:bg-zinc-200";
export const PILL_ACTIVE_CLS =
  "inline-flex h-9 items-center rounded-full border border-transparent bg-zinc-900 px-3.5 text-[12px] font-medium text-white shadow-sm transition-all duration-200 hover:border-zinc-800 hover:bg-zinc-800";

export const PILL_MENU_IDLE_CLS = `${PILL_CLS} border-zinc-200 hover:border-zinc-300`;
export const PILL_MENU_TRIGGER_CLS =
  "min-w-28 max-w-full justify-between gap-3 outline-none focus-visible:ring-2 focus-visible:ring-zinc-400";
// Popover rows only: a phone's menu is a drawer, whose rows are MENU_DRAWER_ITEM_CLS.
export const PILL_MENU_OPTION_CLS =
  "sm:min-h-10 sm:gap-5 sm:text-[12px] sm:leading-[18px]";
export const PILL_INPUT_CLS =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 focus-within:ring-2 focus-within:ring-zinc-400";
/** An outlined pill that opens an editor for a custom value; it darkens its border while the editor is open. */
export const PILL_CUSTOM_ENTRY_CLS =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-600 transition-colors " +
  "hover:border-zinc-400 hover:bg-zinc-50 outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 " +
  "data-[popup-open]:border-zinc-900 data-[popup-open]:text-zinc-900";

export const CHIP_BASE_CLS =
  "flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-all duration-150 select-none";
export const CHIP_IDLE_CLS =
  "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-900 hover:text-zinc-900";
export const CHIP_ACTIVE_CLS =
  "border-zinc-900 bg-zinc-900 text-white";

/** A row of the side navigation beside a long page: the Me page, and the section rail. */
export const SIDE_NAV_ITEM_CLS = "rounded-lg px-3 py-2 text-sm transition-colors";
export const SIDE_NAV_ITEM_IDLE_CLS = "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900";
export const SIDE_NAV_ITEM_ACTIVE_CLS = "bg-zinc-100 font-medium text-zinc-900";

export const ICON_NAV_BTN_CLS =
  "inline-flex shrink-0 items-center justify-center rounded-lg transition-colors " +
  "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-100 active:text-zinc-900";

export const IMAGE_CONTROL_CLS =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full cursor-pointer text-zinc-500 transition-colors " +
  "hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-100 active:text-zinc-900 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-40 " +
  "disabled:hover:bg-transparent disabled:hover:text-zinc-500 disabled:active:bg-transparent disabled:active:text-zinc-500";

export const FEEDBACK_LINK_CLS =
  "text-zinc-500 underline underline-offset-2 transition-colors " +
  "hover:text-zinc-900";

/** A page section that a contents link or hash can jump to, clear of the sticky nav. */
/** Clears the nav and the sticky section chips above it. */
export const ANCHORED_SECTION_CLS = "flex scroll-mt-[calc(var(--nav-height)+4.5rem)] flex-col gap-4";
export const SECTION_HEADING_ROW_CLS = "flex items-center justify-between gap-3 border-b border-zinc-200 pb-2";

export const SECTION_VIEW_ALL_LINK_CLS =
  "shrink-0 whitespace-nowrap text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900";

export const TEXT_LINK_CLS =
  "text-zinc-700 underline decoration-zinc-300 underline-offset-4 transition-colors " +
  "hover:text-zinc-900 hover:decoration-zinc-500";

// Over busy content, compose with FROSTED_OVERLAY_CHROME_CLS.
export const ICON_CLOSE_BTN_CLS =
  "inline-flex shrink-0 items-center justify-center rounded-full transition-colors " +
  "text-zinc-500 hover:bg-red-50 hover:text-red-500 active:bg-red-50 active:text-red-500";

// A card action that mouse users see on hover or focus inside the `group` card; touch has no hover,
// so it stays visible there.
export const HOVER_REVEAL_CLS =
  "pointer-fine:xs:opacity-0 pointer-fine:xs:group-hover:opacity-100 pointer-fine:xs:group-focus-within:opacity-100";

export const FROSTED_OVERLAY_CHROME_CLS =
  "border border-zinc-200/80 bg-white/95 shadow-sm backdrop-blur-sm";

export const PRICE_DISCLAIMER_WARN_CLS =
  "font-semibold text-zinc-500";
export const PRICE_DISCLAIMER_BODY_CLS =
  "text-zinc-500";
export const PRICE_DISCLAIMER_ICON_CLS =
  "shrink-0 text-zinc-400";

export const UTILITY_BTN_CLS =
  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs " +
  "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 " +
  "transition-colors";

export const AI_TAG_CLS =
  "rounded px-1 text-[10px] leading-[14px] font-semibold tracking-wide bg-zinc-900/[0.08] text-zinc-900";

// Iris's reply text, and anything the chat writes in her voice.
export const IRIS_PROSE_CLS = "prose prose-sm max-w-none prose-p:my-2 prose-headings:mb-1 prose-hr:hidden";

// Review findings: strengths and weaknesses are told apart by icon shape as well as colour.
export const REVIEW_POSITIVE_CLS = "text-emerald-600";
export const REVIEW_NEGATIVE_CLS = "text-amber-600";
// Tint of the chip that says which way a lens's overall verdict leans; a disputed verdict uses `mixed`.
export const REVIEW_VERDICT_CHIP_CLS = {
  positive: "bg-emerald-50 text-emerald-700",
  negative: "bg-amber-50 text-amber-700",
  mixed: "bg-zinc-100 text-zinc-600",
} as const;

// Bottom drawers animate with transitions on Base UI's state attributes, not keyframes: a swipe
// release has to continue from where the finger left off. The popup moves through `transform`,
// the property Base UI writes inline while swiping; the nested-drawer `scale` is separate.
export const DRAWER_BACKDROP_MOTION_CLS =
  "opacity-[calc(1_-_var(--drawer-swipe-progress,0))] transition-[opacity,background-color] duration-200 ease-out motion-reduce:transition-none " +
  "data-[swiping]:duration-0 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0";
export const DRAWER_POPUP_MOTION_CLS =
  "[transform:translateY(var(--drawer-swipe-movement-y))] transition-[transform,scale,opacity] duration-200 ease-out motion-reduce:transition-none " +
  "data-[starting-style]:[transform:translateY(100%)] data-[ending-style]:[transform:translateY(100%)]";

// Surface of a card Iris shows in the chat for the user to act on: gear, sign-in.
export const CHAT_CARD_CLS = "w-full max-w-[560px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm";

export const NAV_CAPSULE_CLS =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-white pr-1 pl-2.5 transition-colors sm:gap-2 sm:pl-3 " +
  "hover:bg-zinc-50";

export const POPUP_SURFACE_CLS =
  "rounded-lg border border-zinc-200 bg-white shadow-lg";

export const POPUP_SCROLL_CLS =
  "overflow-x-hidden overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgb(212_212_216)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300/70";

// overflow-hidden is required: it clips the edge rows' hover to the rounded corners. Rows must
// carry no popup-level vertical padding, or the hover never reaches the edge: list menus use
// MenuPopup (components/ui/menu.tsx), which clears it; other popups built on this give their
// rows' hover the same room by leaving the padding off.
export const MENU_POPUP_CLS =
  POPUP_SURFACE_CLS + " " +
  "overflow-hidden origin-(--transform-origin) duration-100 " +
  "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 " +
  "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95";

export const MENU_ITEM_CLS =
  "flex items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-600 outline-none transition-colors hover:bg-zinc-50 hover:text-zinc-900 data-[highlighted]:bg-zinc-50 data-[highlighted]:text-zinc-900";
export const MENU_ITEM_DANGER_CLS =
  "flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 outline-none transition-colors hover:bg-red-50 data-[highlighted]:bg-red-50";

// Below `sm` a menu is a bottom drawer (components/ui/menu.tsx). Its rows are 48px touch targets that
// fill the sheet edge to edge, like popover rows, so the list carries no vertical padding.
export const MENU_DRAWER_POPUP_CLS =
  "fixed inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-2xl border border-b-0 border-zinc-200 bg-white pb-[var(--safe-inset-bottom)] shadow-2xl outline-none " +
  DRAWER_POPUP_MOTION_CLS;
export const MENU_DRAWER_HEADER_CLS =
  "flex h-11 shrink-0 items-center border-b border-zinc-200 px-5 text-[15px] font-semibold text-zinc-900";
export const MENU_DRAWER_ITEM_CLS =
  "flex min-h-12 w-full items-center gap-3 px-5 py-2.5 text-left text-[15px] text-zinc-700 outline-none transition-colors hover:bg-zinc-50 hover:text-zinc-900 active:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:text-zinc-900";
export const MENU_DRAWER_ITEM_DANGER_CLS =
  "flex min-h-12 w-full items-center gap-3 px-5 py-2.5 text-left text-[15px] text-red-600 outline-none transition-colors hover:bg-red-50 active:bg-red-50 focus-visible:bg-red-50";
export const MENU_DRAWER_ITEM_ACTIVE_CLS = "bg-zinc-50 font-semibold text-zinc-900";

// "Owned" marks: light, never a signal colour or the zinc-900 fill. The corner and dot forms sit on a
// thumbnail inside a `relative` box; the inline badge follows a name where there is no thumbnail.
export const OWNED_MARK_CHECK_CLS = "size-3 shrink-0";
export const OWNED_MARK_CORNER_CLS =
  "pointer-events-none absolute top-1.5 left-1.5 z-10 inline-flex h-5 items-center gap-[3px] rounded-full border border-zinc-200 bg-white/90 px-[7px] " +
  "text-[11px] leading-none font-semibold whitespace-nowrap text-zinc-900";
export const OWNED_MARK_DOT_CLS =
  "absolute top-[3px] left-[3px] z-10 grid size-[18px] place-items-center rounded-full border border-zinc-200 bg-white/90 text-zinc-900";
export const OWNED_MARK_INLINE_CLS =
  "inline-flex h-[18px] shrink-0 items-center gap-[3px] rounded-md border border-zinc-300 bg-white px-1.5 " +
  "text-[10px] leading-none font-semibold whitespace-nowrap text-zinc-900";

export const SUPPORT_HEART_CLS = "fill-[#c66870] text-[#c66870]";
