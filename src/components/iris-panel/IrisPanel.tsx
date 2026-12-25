"use client";

import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import AiTag from "@/components/iris/AiTag";
import type { IrisPanelRequest } from "@/context/IrisPanelProvider";
import { useCurrentPagePath } from "@/hooks/useCurrentPagePath";
import { IRIS_PANEL_WIDTH, Z } from "@/config/ui";
import { ICON_CLOSE_BTN_CLS, SKELETON_CLS, TEXT_LINK_CLS } from "@/config/ui-tokens";
import { askIrisChatDataQuery } from "@/lib/askiris/chat-data";
import { cn } from "@/lib/utils";

// Keep the shell (Drawer, Back/route close, slide transition) static while splitting the heavy
// AskIrisChat bundle (AI SDK, markdown pipeline, history UI) into a lazy chunk.
const loadAskIrisChat = () => import("@/components/askiris/AskIrisChat");

function PanelPlaceholderTopBar({ layout, onClose }: { layout: "side" | "sheet"; onClose: () => void }) {
  const t = useTranslations("AskIris");
  return (
    <div className="flex h-12 shrink-0 items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
          Iris
          <AiTag />
        </span>
        <span className={cn(SKELETON_CLS, "h-7 w-20 rounded-full")} />
      </div>
      {/* Always show close on side panels and on tablet sheets (640-1023px) where TabBar is hidden. */}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("closePanel")}
        className={cn(ICON_CLOSE_BTN_CLS, "h-8 w-8", layout === "sheet" && "hidden sm:inline-flex")}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Matches AskIrisEmptyState geometry while the chat chunk or catalog data loads. */
function IrisPanelSkeleton({ layout, onClose }: { layout: "side" | "sheet"; onClose: () => void }) {
  const t = useTranslations("AskIris");
  return (
    <div role="status" aria-label={t("loadingConversation")} className="flex h-full w-full flex-col px-4">
      <PanelPlaceholderTopBar layout={layout} onClose={onClose} />
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 pb-6 text-center"
      >
        <div className={cn(SKELETON_CLS, layout === "sheet" ? "size-16 rounded-full" : "size-18 rounded-full")} />
        <div className="flex flex-col items-center gap-2">
          <div className={cn(SKELETON_CLS, "h-6 w-36 rounded-md")} />
          <div className={cn(SKELETON_CLS, "h-4 w-56 rounded-md")} />
        </div>
        <div className={cn(SKELETON_CLS, "h-12 w-full max-w-2xl rounded-3xl")} />
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex flex-wrap justify-center gap-2.5">
            <div className={cn(SKELETON_CLS, "h-9 w-22 rounded-full")} />
            <div className={cn(SKELETON_CLS, "h-9 w-20 rounded-full")} />
            <div className={cn(SKELETON_CLS, "h-9 w-16 rounded-full")} />
          </div>
          <div className="flex flex-col items-center gap-2.5">
            <div className={cn(SKELETON_CLS, "h-9 w-56 rounded-full")} />
            <div className={cn(SKELETON_CLS, "h-9 w-64 rounded-full")} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PanelErrorState({
  layout,
  onClose,
  onRetry,
}: {
  layout: "side" | "sheet";
  onClose: () => void;
  onRetry: () => void;
}) {
  const t = useTranslations("AskIris");
  return (
    <div className="flex h-full w-full flex-col px-4">
      <PanelPlaceholderTopBar layout={layout} onClose={onClose} />
      <div className="flex flex-1 flex-col items-center justify-center px-4 text-center text-sm text-zinc-500">
        <p>
          {t.rich("errorRetry", {
            retry: (chunks) => (
              <button
                type="button"
                onClick={onRetry}
                className={cn(TEXT_LINK_CLS, "cursor-pointer font-medium text-zinc-800")}
              >
                {chunks}
              </button>
            ),
          })}
        </p>
      </div>
    </div>
  );
}

class IrisChatErrorBoundary extends Component<
  { onError: () => void; fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Runs its effect only once its Suspense sibling has resolved and committed. */
function ChatLoadedSignal({ onLoaded }: { onLoaded: () => void }) {
  useEffect(() => {
    onLoaded();
  }, [onLoaded]);
  return null;
}

/**
 * Ask Iris beside the page: a side panel below the nav on wide screens, which the page makes
 * room for and which expands in place over it; on narrow ones, a full-screen sheet above the tab
 * bar, so the tab bar shows Iris as the current section. Both stay mounted while closed, keeping
 * the chat.
 */
export default function IrisPanel({
  layout,
  shown,
  request,
  onClose,
}: {
  layout: "side" | "sheet";
  shown: boolean;
  request: IrisPanelRequest | null;
  onClose: () => void;
}) {
  const locale = useLocale();
  const data = useQuery(askIrisChatDataQuery(locale));
  const pagePath = useCurrentPagePath();
  const side = useExpanded(shown && layout === "side");
  useBackCloses(shown && layout === "sheet", onClose);
  const expanded = layout === "sheet" || side.expanded;
  const openCount = useOpenCount(shown);

  // Lazy wrapper is held in state so retrying after a chunk error replaces React's cached rejection.
  const [LazyAskIrisChat, setLazyAskIrisChat] = useState(() => lazy(loadAskIrisChat));
  const [retryKey, setRetryKey] = useState(0);
  const [chunkFailed, setChunkFailed] = useState(false);
  const [chatLoaded, setChatLoaded] = useState(false);

  const handleChatLoaded = useCallback(() => setChatLoaded(true), []);
  const handleChunkError = useCallback(() => setChunkFailed(true), []);

  const retryLoad = useCallback(() => {
    setChunkFailed(false);
    setLazyAskIrisChat(() => lazy(loadAskIrisChat));
    setRetryKey((key) => key + 1);
    if (data.isError) {
      void data.refetch();
    }
  }, [data]);

  // If a previous chunk load failed, reopening the panel automatically retries instead of staying stuck.
  const prevShown = useRef(shown);
  useEffect(() => {
    const reopened = !prevShown.current && shown;
    prevShown.current = shown;
    if (reopened && chunkFailed) {
      retryLoad();
    }
  }, [shown, chunkFailed, retryLoad]);

  // Do not mount the chat for the first time while hidden (closing mid-load cancels the unstarted
  // request instead of emitting askiris_view or sending /api/chat behind the user's back). Once
  // loaded while visible, keep it mounted so an active reply survives closing.
  const mountChat = shown || chatLoaded;

  let chat: ReactNode = null;
  if (mountChat) {
    if (data.isError) {
      chat = <PanelErrorState layout={layout} onClose={onClose} onRetry={retryLoad} />;
    } else if (!data.data) {
      chat = <IrisPanelSkeleton layout={layout} onClose={onClose} />;
    } else {
      chat = (
        <IrisChatErrorBoundary
          key={retryKey}
          onError={handleChunkError}
          fallback={<PanelErrorState layout={layout} onClose={onClose} onRetry={retryLoad} />}
        >
          <Suspense fallback={<IrisPanelSkeleton layout={layout} onClose={onClose} />}>
            <LazyAskIrisChat
              shell={{ variant: "panel", layout, openCount, pagePath, request, onClose, expanded, onExpandedChange: side.setExpanded }}
              linkTargets={data.data.linkTargets}
              lenses={data.data.lenses}
            />
            <ChatLoadedSignal onLoaded={handleChatLoaded} />
          </Suspense>
        </IrisChatErrorBoundary>
      );
    }
  }

  if (layout === "side") {
    return (
      <aside
        aria-label="Iris"
        data-iris=""
        // Expanding moves the left edge, so the width animates instead of jumping.
        style={{ left: expanded ? 0 : `calc(100% - ${IRIS_PANEL_WIDTH}px)` }}
        className={cn(
          "fixed right-0 bottom-0 flex flex-col bg-white",
          !expanded && "border-l border-zinc-200",
          // --nav-height leaves out the nav's 1px bottom border, which the panel would cover: it stacks above the nav.
          "top-[calc(var(--nav-height)+1px)] pb-[var(--safe-inset-bottom)]",
          // Hidden by sliding out, not `hidden`, so closing can animate; visibility keeps it out of focus and the accessibility tree once out.
          "transition-[left,translate,visibility] duration-300 ease-out motion-reduce:transition-none starting:translate-x-full",
          !shown && "invisible translate-x-full",
          Z.fixed,
        )}
      >
        {chat}
      </aside>
    );
  }

  return (
    // A Base UI drawer only for its keyboard handling; otherwise it acts as a page. Not modal and
    // not dismissed by outside presses: the tab bar below stays usable, and its Ask Iris button
    // and Back close it. Base UI has no switch to turn off swiping, so a swipe neither closes it
    // nor, with the transform pinned, moves it.
    <Drawer.Root
      open={shown}
      onOpenChange={(open, details) => !open && details.reason !== "swipe" && onClose()}
      modal={false}
      disablePointerDismissal
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal keepMounted>
          {/* No z-index, like every portaled popup (see Z): popups opened from the sheet, History among them, stack above it.
              The opaque popup reaches down to --tab-bar-height (0 while the keyboard is up) and lifts its
              chat with bottom padding so minor iOS visualViewport gaps behind a translucent keyboard reveal white, not the page behind. */}
          <Drawer.Viewport className="fixed inset-x-0 top-0 bottom-[var(--tab-bar-height)]">
            <Drawer.Popup
              aria-label="Iris"
              data-iris=""
              className={cn(
                "absolute inset-0 flex flex-col bg-white pt-[var(--safe-inset-top)] pb-[max(0px,calc(var(--drawer-keyboard-inset,0px)-var(--tab-bar-height)))] transform-none!",
                // A drawer opened from the sheet (History) is nested and gets no backdrop of its own, so the sheet dims itself.
                "after:pointer-events-none after:absolute after:inset-0 after:bg-zinc-950/40 after:opacity-0 after:transition-opacity after:duration-200 data-[nested-drawer-open]:after:opacity-100",
              )}
            >
              <div className="flex min-h-0 flex-1 flex-col">{chat}</div>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

/**
 * The phone's Back closes the open sheet: opening adds a history entry, which closing takes back.
 * Moving to another page (a tab, a link in a reply) closes it and leaves the entry, which now sits
 * under the page left behind.
 */
function useBackCloses(active: boolean, onClose: () => void) {
  const pathname = usePathname();
  const pushedEntry = useRef(false);
  const openedOn = useRef(pathname);
  const close = useEffectEvent(onClose);

  // Push and take back in one place, not in an effect's cleanup: React may tear an effect down and
  // set it up again while the sheet stays open, and Back from that cleanup would close it.
  useEffect(() => {
    if (active && !pushedEntry.current) {
      window.history.pushState(null, "", window.location.href);
      pushedEntry.current = true;
    } else if (!active && pushedEntry.current) {
      pushedEntry.current = false;
      window.history.back();
    }
  }, [active]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const onPopState = () => {
      pushedEntry.current = false;
      close();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [active]);

  useEffect(() => {
    if (openedOn.current === pathname) {
      return;
    }
    openedOn.current = pathname;
    if (active) {
      pushedEntry.current = false;
      close();
    }
  }, [pathname, active]);
}

/**
 * Whether Iris covers the page. Expanding adds a history entry, so Back collapses it instead of
 * leaving the page; closing Iris or moving to another page collapses it.
 */
/** How many times the panel has been shown; stays mounted while closed, so this marks each opening. */
function useOpenCount(shown: boolean) {
  const [opens, setOpens] = useState({ shown, count: shown ? 1 : 0 });
  if (opens.shown !== shown) {
    setOpens({ shown, count: shown ? opens.count + 1 : opens.count });
  }
  return opens.count;
}

function useExpanded(shown: boolean) {
  const pathname = usePathname();
  const [expanded, setExpandedState] = useState(false);
  const pushedEntry = useRef(false);

  const setExpanded = useCallback((next: boolean) => {
    if (next) {
      window.history.pushState(null, "", window.location.href);
      pushedEntry.current = true;
    } else if (pushedEntry.current) {
      pushedEntry.current = false;
      window.history.back();
    }
    setExpandedState(next);
  }, []);

  useEffect(() => {
    if (!expanded) {
      return;
    }
    const onPopState = () => {
      pushedEntry.current = false;
      setExpandedState(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [expanded]);

  // A link outside Iris (the nav, its menu) leads to a page Iris covers. One to the current page
  // changes no path, so the pathname rule below would leave Iris over it; the link's own
  // navigation pushes an entry, so the one pushed on expanding stays.
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.closest("[data-iris]") || link.target === "_blank" || link.origin !== window.location.origin) {
        return;
      }
      pushedEntry.current = false;
      setExpandedState(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [expanded]);

  // Closing Iris collapses it, taking back the entry Back would have stepped over.
  useEffect(() => {
    if (!shown) {
      setExpanded(false);
    }
  }, [shown, setExpanded]);

  const expandedOn = useRef(pathname);
  useEffect(() => {
    if (expandedOn.current === pathname) {
      return;
    }
    expandedOn.current = pathname;
    // Another page: the pushed entry now sits under the page left behind, so it stays.
    pushedEntry.current = false;
    setExpandedState(false);
  }, [pathname]);

  return { expanded, setExpanded };
}
