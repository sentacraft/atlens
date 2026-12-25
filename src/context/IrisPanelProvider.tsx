"use client";

import {
  Component,
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useBreakpoint } from "@/hooks/useViewport";
import { track } from "@/lib/analytics/analytics";
import { askIrisChatDataQuery } from "@/lib/askiris/chat-data";
import type { StarterPool } from "@/lib/askiris/starter-questions";
import { askIrisPagePath, takePanelConversationParam, type IrisEntryPoint, type IrisRequest } from "@/lib/url/askiris";
import { ASK_IRIS_PATH } from "@/lib/url/routes";
import { IRIS_PANEL_WIDTH, PAGE_MAX_WIDTH, Z } from "@/config/ui";
import { cn } from "@/lib/utils";

// Split the chat panel (AI SDK, markdown pipeline, history UI) out of the root layout's initial
// bundle; it loads on first open while the lightweight shell renders immediately.
const IrisPanel = lazy(() => import("@/components/iris-panel/IrisPanel"));

/** One opening as the panel receives it; `open` is an opening with nothing to hand in. */
export type IrisPanelRequest = (IrisRequest | { kind: "open" }) & { id: number };

/**
 * Opens Iris beside the page: a side panel on wide screens, a bottom sheet on narrow ones. Each
 * opening starts a new conversation, sending the request's question at once.
 */
export type OpenIris = (open: { from: IrisEntryPoint; request?: IrisRequest; pool?: StarterPool }) => void;

export interface IrisControls {
  openIris: OpenIris;
  /** Hides the panel or sheet; on the Ask Iris page, goes back to the last page before it. */
  closeIris: () => void;
  /** Whether Iris is on screen: the panel, the sheet or the Ask Iris page. */
  irisShown: boolean;
}

const IrisPanelContext = createContext<IrisControls | null>(null);

function IrisPanelShell({ layout, children }: { layout: "side" | "sheet"; children: ReactNode }) {
  if (layout === "side") {
    return (
      <aside
        aria-label="Iris"
        data-iris=""
        style={{ left: `calc(100% - ${IRIS_PANEL_WIDTH}px)` }}
        className={cn(
          "fixed right-0 bottom-0 flex flex-col border-l border-zinc-200 bg-white",
          "top-[calc(var(--nav-height)+1px)] pb-[var(--safe-inset-bottom)]",
          Z.fixed,
        )}
      >
        {children}
      </aside>
    );
  }
  return (
    <div
      aria-label="Iris"
      data-iris=""
      className={cn(
        "fixed inset-x-0 top-0 bottom-[var(--tab-bar-height)] flex flex-col bg-white pt-[var(--safe-inset-top)]",
        Z.fixed,
      )}
    >
      {children}
    </div>
  );
}

function IrisPanelLoading({ layout }: { layout: "side" | "sheet" }) {
  const t = useTranslations("AskIris");
  return (
    <IrisPanelShell layout={layout}>
      <p className="grid flex-1 place-items-center text-sm text-zinc-500">{t("loadingConversation")}</p>
    </IrisPanelShell>
  );
}

class IrisPanelErrorBoundary extends Component<
  { layout: "side" | "sheet"; shown: boolean; fallbackText: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      if (!this.props.shown) {
        return null;
      }
      return (
        <IrisPanelShell layout={this.props.layout}>
          <p className="grid flex-1 place-items-center px-6 text-center text-sm text-zinc-500">
            {this.props.fallbackText}
          </p>
        </IrisPanelShell>
      );
    }
    return this.props.children;
  }
}

export function IrisPanelProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("AskIris");
  const wide = useBreakpoint("lg");
  const pathname = usePathname();
  const router = useRouter();
  const onAskIrisPage = pathname.startsWith(ASK_IRIS_PATH);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [request, setRequest] = useState<IrisPanelRequest | null>(null);
  const nextRequestId = useRef(0);
  const shown = open && !onAskIrisPage;
  const locale = useLocale();
  const queryClient = useQueryClient();

  // The panel cannot draw a chat without this data, so it is fetched while the page is idle
  // rather than when Iris is first opened.
  useEffect(() => {
    if (onAskIrisPage) {
      return;
    }
    const prefetch = () => void queryClient.prefetchQuery(askIrisChatDataQuery(locale));
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    let timerId: number | undefined;
    const schedule = () => {
      timerId = window.setTimeout(prefetch, 2000);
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
  }, [queryClient, locale, onAskIrisPage]);

  const routeRef = useRef({ wide, onAskIrisPage, router });
  useEffect(() => {
    routeRef.current = { wide, onAskIrisPage, router };
  }, [wide, onAskIrisPage, router]);

  const lastPage = useRef<string | null>(null);
  useEffect(() => {
    if (!onAskIrisPage) {
      lastPage.current = pathname + window.location.search;
    }
  }, [pathname, onAskIrisPage]);

  const openIris = useCallback<OpenIris>(({ from, request: next, pool }) => {
    const route = routeRef.current;
    const opened = (surface: "page" | "panel" | "sheet") => track("askiris_open", { entry: from, surface, pool });
    if (route.onAskIrisPage) {
      opened("page");
      route.router.push(
        askIrisPagePath(
          next?.kind === "conversation"
            ? { conversationId: next.conversationId }
            : { question: next?.kind === "question" ? next.text : undefined },
        ),
      );
      return;
    }
    opened(route.wide ? "panel" : "sheet");
    setMounted(true);
    setOpen(true);
    nextRequestId.current += 1;
    setRequest({ ...(next ?? { kind: "open" }), id: nextRequestId.current });
  }, []);
  useEffect(() => {
    const conversationId = takePanelConversationParam();
    if (conversationId) {
      openIris({ from: "sign_in", request: { kind: "conversation", conversationId } });
    }
  }, [openIris]);
  const close = useCallback(() => setOpen(false), []);
  const closeIris = useCallback(() => {
    if (routeRef.current.onAskIrisPage) {
      routeRef.current.router.push(lastPage.current ?? "/");
    } else {
      setOpen(false);
    }
  }, []);
  const irisShown = shown || onAskIrisPage;
  const controls = useMemo(() => ({ openIris, closeIris, irisShown }), [openIris, closeIris, irisShown]);

  useEffect(() => {
    const beside = shown && wide;
    const root = document.documentElement.style;
    root.setProperty("--iris-panel-width", beside ? `${IRIS_PANEL_WIDTH}px` : "0px");
    // The page keeps the left edge it had when centred in the full width, so it narrows from the
    // right instead of re-centring, which slid wide pages to the left.
    root.setProperty("--iris-page-start", beside ? `max(0px, (100% - ${PAGE_MAX_WIDTH}) / 2)` : "0px");
  }, [shown, wide]);

  const layout = wide ? "side" : "sheet";

  return (
    <IrisPanelContext value={controls}>
      {children}
      {/* Stays mounted while closed, so reopening continues the conversation. Suspense covers
          both the lazy chunk load and the panel's useSearchParams read. */}
      {mounted && (
        <IrisPanelErrorBoundary layout={layout} shown={shown} fallbackText={t("errorUnavailable")}>
          <Suspense fallback={shown ? <IrisPanelLoading layout={layout} /> : null}>
            <IrisPanel layout={layout} shown={shown} request={request} onClose={close} />
          </Suspense>
        </IrisPanelErrorBoundary>
      )}
    </IrisPanelContext>
  );
}

export function useIris(): IrisControls {
  const controls = useContext(IrisPanelContext);
  if (!controls) {
    throw new Error("useIris must be used within IrisPanelProvider");
  }
  return controls;
}
