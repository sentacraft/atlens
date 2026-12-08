// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import LensReviewSummary from "../LensReviewSummary";
import type { LensReviewsView } from "@/lib/lens/reviews-view";

const view = vi.hoisted(() => ({ current: null as unknown }));
const openSignIn = vi.hoisted(() => vi.fn());

vi.mock("next-intl", () => ({
  useLocale: () => "zh",
  useFormatter: () => ({ list: (items: string[], options?: { type: string }) => items.join(options?.type === "conjunction" ? " & " : ", "), dateTime: (date: Date) => `${date.getFullYear()}/${date.getMonth() + 1}` }),
  useTranslations: () =>
    Object.assign(
      (key: string, values?: Record<string, string | number>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
      { rich: (key: string, tags: Record<string, (chunks: string) => unknown>) => [key, ...Object.values(tags).map((tag) => tag(""))] },
    ),
}));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/lens/reviews-client", () => ({
  lensReviewsQuery: (id: string) => ({ queryKey: ["lens-reviews", id], queryFn: async () => view.current }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: null }) },
  accountUser: () => undefined,
}));
vi.mock("@/context/SignInDialogProvider", () => ({ useSignInDialog: () => openSignIn }));

afterEach(() => {
  cleanup();
  openSignIn.mockClear();
  scrollIntoView.mockClear();
  window.history.replaceState(null, "", "/");
});

const claim = (aspect: string, polarity: string, text: string, sources: string[]) => ({
  aspect,
  polarity,
  agreement: sources.length > 1 ? "consensus" : "single_source",
  text,
  sources,
  reviewCount: sources.length,
  outletCount: sources.length,
  details: [],
  staleness: [],
  otherMount: false,
});

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

function renderWith(data: LensReviewsView, client = new QueryClient()) {
  view.current = data;
  return render(
    <QueryClientProvider client={client}>
      <LensReviewSummary lensId="lens" />
    </QueryClientProvider>,
  );
}

const LOCKED_GROUPS = [
  { group: "image", count: 2, aspects: ["bokeh", "vignetting"] },
  { group: "focus", count: 2, aspects: ["autofocus", "manual_focus"] },
];

const LOCKED = {
  sources: [DATA_SOURCES()[0]],
  claims: [claim("overall", "positive", "Solid overall", ["a"])],
  locked: { groups: LOCKED_GROUPS },
} as LensReviewsView;

function DATA_SOURCES() {
  return [
    { id: "a", url: "https://example.com/a", site: "Site A", kind: "measured" },
    { id: "b", url: "https://example.com/b", site: "Site B", kind: "hands_on" },
  ];
}

const DATA = {
  sources: [
    { id: "a", url: "https://example.com/a", site: "Site A", kind: "measured" },
    { id: "b", url: "https://example.com/b", site: "Site B", kind: "hands_on" },
  ],
  claims: [
    claim("bokeh", "positive", "Pleasing background blur", ["a", "b"]),
    claim("autofocus", "negative", "Autofocus is slow", ["b"]),
    claim("vignetting", "mixed", "Vignetting wide open", ["a"]),
    { ...claim("manual_focus", "mixed", "The two reviews disagree", ["a", "b"]), agreement: "conflict" },
  ],
} as LensReviewsView;

describe("LensReviewSummary", () => {
  it("shows strengths and weaknesses first and the mixed findings only once expanded", async () => {
    renderWith(DATA);
    expect(await screen.findByText("Pleasing background blur")).toBeTruthy();
    expect(screen.getByText("Autofocus is slow")).toBeTruthy();
    expect(screen.queryByText("Vignetting wide open")).toBeNull();

    expect(screen.getByText("disagree(aspects.manual_focus)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "expand(4)" }));
    expect(screen.getByText("Vignetting wide open")).toBeTruthy();
    expect(screen.getByText("groups.image")).toBeTruthy();
    expect(screen.queryByText(/^count\(/)).toBeNull();
  });

  it("lists each disputed aspect once when multiple peer conflict claims share an aspect", async () => {
    renderWith({
      ...DATA,
      claims: [
        ...DATA.claims,
        { ...claim("manual_focus", "mixed", "Another disputed point on focus throw", ["a", "b"]), agreement: "conflict" },
      ],
    } as LensReviewsView);
    expect(await screen.findByText("disagree(aspects.manual_focus)")).toBeTruthy();
  });

  it("groups peer claims on the same aspect under a single aspect label in the expanded view", async () => {
    renderWith({
      ...DATA,
      claims: [
        claim("autofocus", "positive", "Fast on still portraits", ["a"]),
        claim("autofocus", "negative", "Audible motor in video", ["b"]),
        claim("bokeh", "mixed", "Busy highlights wide open", ["a"]),
      ],
    } as LensReviewsView);
    expect(await screen.findByText("Fast on still portraits")).toBeTruthy();
    expect(screen.getByText("Audible motor in video")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "expand(3)" }));
    expect(screen.getAllByText("aspects.autofocus")).toHaveLength(1);
    expect(screen.getByText("Fast on still portraits")).toBeTruthy();
    expect(screen.getByText("Audible motor in video")).toBeTruthy();
  });

  it("lists the reviews behind a finding from its button, numbered as the full view numbers them", async () => {
    renderWith(DATA);
    fireEvent.click(await screen.findByRole("button", { name: "reviewSources(2,aspects.bokeh)" }));
    const siteA = await screen.findByRole("link", { name: /Site A/ });
    expect(siteA.getAttribute("href")).toBe("https://example.com/a");
    expect(siteA.textContent).toMatch(/^1/);
    expect(screen.getByRole("link", { name: /Site B/ }).textContent).toMatch(/^2/);
  });

  it("names the sites behind a finding on its button, two at most and then how many more", async () => {
    const sources = ["a", "b", "c", "d"].map((id) => ({ id, url: `https://example.com/${id}`, site: `Site ${id.toUpperCase()}`, kind: "measured" }));
    renderWith({
      sources,
      claims: [
        claim("bokeh", "positive", "Pleasing background blur", ["a", "b"]),
        claim("autofocus", "negative", "Autofocus is slow", ["a", "b", "c", "d"]),
        claim("build", "positive", "Solid build", ["d"]),
      ],
    } as LensReviewsView);
    expect(await screen.findByRole("button", { name: "reviewSources(2,aspects.bokeh)" })).toHaveProperty("textContent", "Site A · Site B");
    expect(screen.getByRole("button", { name: "reviewSources(4,aspects.autofocus)" }).textContent).toBe("namedMore(Site A · Site B,2)");
    expect(screen.getByRole("button", { name: "reviewSources(1,aspects.build)" }).textContent).toBe("Site D");
  });

  it("names a site once when several of its reviews back a finding", async () => {
    const sources = [
      { id: "a", url: "https://example.com/a", site: "Site A", kind: "measured" },
      { id: "a2", url: "https://example.com/a2", site: "Site A", kind: "hands_on" },
    ];
    renderWith({ sources, claims: [claim("bokeh", "positive", "Pleasing background blur", ["a", "a2"])] } as LensReviewsView);
    expect((await screen.findByRole("button", { name: "reviewSources(2,aspects.bokeh)" })).textContent).toBe("Site A");
  });

  it("falls back to the review count when none of a finding's sources is known", async () => {
    renderWith({ sources: [], claims: [claim("bokeh", "positive", "Pleasing background blur", ["gone"])] } as LensReviewsView);
    expect((await screen.findByRole("button", { name: "reviewSources(1,aspects.bokeh)" })).textContent).toBe("reviewCount(1)");
  });

  it("leaves the aspect off collapsed findings, whose sentences already name it", async () => {
    renderWith(DATA);
    expect(await screen.findByText("Pleasing background blur")).toBeTruthy();
    expect(screen.queryByText("aspects.bokeh")).toBeNull();
  });

  it("lists a finding's other points inline in the full view, each cited by its site like the finding itself", async () => {
    renderWith({
      ...DATA,
      claims: [...DATA.claims, { ...claim("focus_breathing", "negative", "Shows focus breathing", ["a"]), details: [{ id: "b", text: "Noticeable in video" }] }],
    } as LensReviewsView);
    expect(screen.queryByText("Noticeable in video")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "expand(5)" }));
    expect(screen.getByText("Noticeable in video")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^showDetails/ })).toBeNull();
    expect(screen.queryAllByRole("button", { name: /^marker\(/ })).toHaveLength(0);

    const buttons = screen.getAllByRole("button", { name: "reviewSources(1,aspects.focus_breathing)" });
    expect(buttons.map((button) => button.textContent)).toEqual(["Site A", "Site B"]);
    fireEvent.click(buttons[1]);
    expect((await screen.findByRole("link", { name: /2\s*Site B/ })).getAttribute("href")).toBe("https://example.com/b");
  });

  it("leaves a point's citation off when its source is unknown", async () => {
    renderWith({
      sources: [{ id: "a", url: "https://example.com/a", site: "Site A", kind: "measured" }],
      claims: [{ ...claim("focus_breathing", "mixed", "Shows focus breathing", ["a"]), details: [{ id: "gone", text: "Noticeable in video" }] }],
    } as LensReviewsView);
    fireEvent.click(await screen.findByRole("button", { name: "expand(1)" }));
    expect(screen.getByText("Noticeable in video")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^reviewSources/ })).toHaveLength(1);
  });

  it("explains a technical aspect from its label", async () => {
    renderWith({ ...DATA, claims: [...DATA.claims, claim("focus_breathing", "negative", "Shows focus breathing", ["a"])] } as LensReviewsView);
    fireEvent.click(await screen.findByRole("button", { name: "expand(5)" }));
    fireEvent.click(screen.getByRole("button", { name: "aspects.focus_breathing" }));
    expect(await screen.findByText("aspectHint.focus_breathing")).toBeTruthy();
  });

  it("leads with the overall verdict, labelled by how reviewers lean", async () => {
    renderWith({ ...DATA, claims: [claim("overall", "positive", "Worth recommending", ["a", "b"]), ...DATA.claims] } as LensReviewsView);
    expect(await screen.findByText("Worth recommending")).toBeTruthy();
    expect(screen.getByText("summary")).toBeTruthy();
    expect(screen.getByText("verdict.positive")).toBeTruthy();
  });

  it("labels a disputed overall verdict as disputed rather than by its lean", async () => {
    renderWith({ ...DATA, claims: [{ ...claim("overall", "mixed", "The reviews reach opposite conclusions", ["a", "b"]), agreement: "conflict" }, ...DATA.claims] } as LensReviewsView);
    expect(await screen.findByText("The reviews reach opposite conclusions")).toBeTruthy();
    expect(screen.getByText("conflict")).toBeTruthy();
    expect(screen.queryByText("verdict.mixed")).toBeNull();
  });

  it("explains why a finding may not hold on the reader's body in one sentence", async () => {
    renderWith({
      ...DATA,
      claims: [{ ...claim("autofocus", "positive", "Fast autofocus", ["a", "b"]), staleness: ["pre_x_trans_iv_body", "unknown_body"], otherMount: true }],
    } as LensReviewsView);
    expect(await screen.findByRole("button", { name: "staleNote(staleCause.pre_x_trans_iv_body, staleCause.unknown_body, staleCause.other_mount)" })).toBeTruthy();
  });

  it("shows a guest only the overall verdict, and counts what signing in adds per group", async () => {
    renderWith(LOCKED);
    expect(await screen.findByText("Solid overall")).toBeTruthy();
    expect(screen.getByText("lockedTitle(4)")).toBeTruthy();
    expect(screen.getByText("groupCount(groups.image,2)")).toBeTruthy();
    expect(screen.getByText("groupCount(groups.focus,2)")).toBeTruthy();
    expect(screen.getByText("aspects.vignetting")).toBeTruthy();

    expect(screen.queryByText("pros")).toBeNull();
    expect(screen.queryByText("cons")).toBeNull();
    expect(screen.queryByText(/^disagree\(/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^expand\(/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "signIn" }));
    expect(openSignIn).toHaveBeenCalledWith("reviews", { returnTo: expect.stringMatching(/#reviews$/) });
  });

  it("asks a guest to sign in even when the lens has no overall verdict", async () => {
    renderWith({ sources: [], claims: [], locked: { groups: LOCKED_GROUPS } } as LensReviewsView);
    expect(await screen.findByText("lockedTitle(4)")).toBeTruthy();
    expect(screen.queryByText("summary")).toBeNull();
  });

  it("shows only the overall verdict when there are no findings to unlock", async () => {
    renderWith({ ...LOCKED, locked: { groups: [] } });
    expect(await screen.findByText("Solid overall")).toBeInTheDocument();
    expect(screen.queryByText(/^lockedTitle/)).toBeNull();
    expect(screen.queryByRole("button", { name: "signIn" })).toBeNull();
  });

  it("opens the findings it asked to sign in for once the full set arrives", async () => {
    const client = new QueryClient();
    renderWith(LOCKED, client);
    fireEvent.click(await screen.findByRole("button", { name: "signIn" }));

    act(() => client.setQueryData(["lens-reviews", "lens"], DATA));
    expect(await screen.findByText("Vignetting wide open")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("opens the findings when a sign-in comes back to them by link", async () => {
    window.history.replaceState(null, "", "/#reviews");
    renderWith(DATA);
    expect(await screen.findByText("Vignetting wide open")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("leaves a guest's findings collapsed even when linked to them", async () => {
    window.history.replaceState(null, "", "/#reviews");
    renderWith(LOCKED);
    expect(await screen.findByText("Solid overall")).toBeTruthy();
    expect(screen.queryByText("Vignetting wide open")).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("renders nothing for a lens without findings", async () => {
    const { container } = renderWith({ sources: [], claims: [] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.innerHTML).toBe("");
  });
});
