import { describe, expect, it } from "vitest";
import { layoutReviews, previewReviews, toLensReviewsView } from "../reviews-view";
import type { LensReviewClaim, LensReviewSource } from "../reviews";

const source = (id: string): LensReviewSource => ({
  id,
  url: `https://example.com/${id}`,
  site: `Site ${id}`,
  lang: "en",
  kind: "hands_on",
  affiliation: "loaned",
  publisher: `Outlet ${id}`,
});
const claim = (aspect: LensReviewClaim["aspect"], polarity: LensReviewClaim["polarity"], sources: string[], extra: Partial<LensReviewClaim> = {}): LensReviewClaim => ({
  aspect,
  polarity,
  agreement: sources.length > 1 ? "consensus" : "single_source",
  text: `${aspect} in English.`,
  textZh: `${aspect} 中文。`,
  sources,
  reviewCount: sources.length,
  outletCount: sources.length,
  ...extra,
});

describe("toLensReviewsView", () => {
  const row = {
    sources: [source("a")],
    claims: [
      claim("autofocus", "negative", ["a"], {
        details: [{ id: "a", text: "Slow.", textZh: "慢。" }],
        staleness: [
          { id: "a", reason: "pre_x_trans_iv_body" },
          { id: "b", reason: "pre_x_trans_iv_body" },
        ],
      }),
    ],
  };

  it("keeps one language and only the fields a page renders", () => {
    const zh = toLensReviewsView(row, "zh");
    expect(zh.claims[0]).toMatchObject({ text: "autofocus 中文。", details: [{ id: "a", text: "慢。" }] });
    expect(zh.claims[0].staleness).toEqual(["pre_x_trans_iv_body"]);
    expect(zh.sources[0]).not.toHaveProperty("affiliation");
    expect(zh.sources[0]).not.toHaveProperty("publisher");
    expect(JSON.stringify(zh)).not.toContain("English");
    expect(toLensReviewsView(row, "en").claims[0].text).toBe("autofocus in English.");
  });
});

describe("layoutReviews", () => {
  const view = toLensReviewsView(
    {
      sources: ["a", "b", "c", "d", "e"].map(source),
      claims: [
        claim("award", "positive", ["e"]),
        claim("overall", "mixed", ["d", "a"], { agreement: "conflict" }),
        claim("vignetting", "mixed", ["a", "b"]),
        claim("distortion", "positive", ["a"]),
        claim("bokeh", "positive", ["a", "b", "c"]),
        claim("autofocus", "negative", ["c", "b"]),
        claim("build", "positive", ["b"]),
        claim("color", "positive", ["c"]),
        claim("sunstar", "positive", ["a"]),
      ],
    },
    "en",
  );
  const layout = layoutReviews(view);

  it("leads with the overall verdict and groups the rest, best-supported first", () => {
    expect(layout.overall?.aspect).toBe("overall");
    expect(layout.groups.map((g) => [g.group, g.aspects.map((b) => b.aspect)])).toEqual([
      ["image", ["bokeh", "vignetting", "distortion", "color", "sunstar"]],
      ["focus", ["autofocus"]],
      ["build", ["build"]],
    ]);
  });

  it("collapses to at most four strengths and four weaknesses, leaving mixed findings for the full view", () => {
    // Ties on review count fall back to group order, image quality first.
    expect(layout.pros.map((c) => c.aspect)).toEqual(["bokeh", "distortion", "color", "sunstar"]);
    expect(layout.cons.map((c) => c.aspect)).toEqual(["autofocus"]);
    expect(layout.total).toBe(8);
  });

  it("leaves awards off the page", () => {
    const shown = [layout.overall, ...layout.groups.flatMap((g) => g.aspects.flatMap((b) => b.claims)), ...layout.pros, ...layout.cons];
    expect(shown.map((c) => c?.aspect)).not.toContain("award");
  });

  it("merges peer claims on the same aspect into one expanded block while capping collapsed sides to one per aspect", () => {
    const peerView = toLensReviewsView(
      {
        sources: ["a", "b", "c", "d"].map(source),
        claims: [
          claim("autofocus", "positive", ["a", "b"], { text: "Fast on stills.", textZh: "静照敏捷。" }),
          claim("autofocus", "negative", ["c", "d"], { text: "Audible motor in video.", textZh: "视频马达声明显。" }),
          claim("build", "positive", ["a", "b"], { text: "Solid shell.", textZh: "做工扎实。" }),
          claim("build", "positive", ["c"], { text: "Metal mount.", textZh: "金属卡口。" }),
          claim("build", "positive", ["d"], { text: "Lightweight matte finish.", textZh: "磨砂减重。" }),
          claim("bokeh", "positive", ["a"], { text: "Smooth bokeh.", textZh: "焦外柔和。" }),
        ],
      },
      "en",
    );
    const peerLayout = layoutReviews(peerView);

    expect(peerLayout.groups).toEqual([
      {
        group: "image",
        aspects: [expect.objectContaining({ aspect: "bokeh", polarity: "positive" })],
      },
      {
        group: "focus",
        aspects: [
          expect.objectContaining({
            aspect: "autofocus",
            polarity: "mixed",
            claims: [
              expect.objectContaining({ text: "Fast on stills." }),
              expect.objectContaining({ text: "Audible motor in video." }),
            ],
          }),
        ],
      },
      {
        group: "build",
        aspects: [
          expect.objectContaining({
            aspect: "build",
            polarity: "positive",
            claims: [
              expect.objectContaining({ text: "Solid shell." }),
              expect.objectContaining({ text: "Metal mount." }),
              expect.objectContaining({ text: "Lightweight matte finish." }),
            ],
          }),
        ],
      },
    ]);

    expect(peerLayout.pros.map((c) => [c.aspect, c.text])).toEqual([
      ["autofocus", "Fast on stills."],
      ["build", "Solid shell."],
      ["bokeh", "Smooth bokeh."],
    ]);
    expect(peerLayout.cons.map((c) => [c.aspect, c.text])).toEqual([["autofocus", "Audible motor in video."]]);
    expect(peerLayout.total).toBe(6);
  });

  it("numbers sources in the order the full view first cites them", () => {
    expect(layout.sourceOrder).toEqual(["d", "a", "b", "c"]);
  });
});

describe("previewReviews", () => {
  const row = {
    sources: ["a", "b", "c", "d", "e", "f"].map(source),
    claims: [
      claim("overall", "positive", ["a"]),
      claim("resolution_center", "positive", ["a", "b"], { details: [{ id: "b", text: "Sharp.", textZh: "锐。" }] }),
      claim("bokeh", "positive", ["b"]),
      claim("color", "positive", ["b"]),
      claim("flare", "positive", ["b"]),
      claim("sunstar", "positive", ["f"]),
      claim("autofocus", "negative", ["c"]),
      claim("vignetting", "mixed", ["d"]),
      claim("manual_focus", "mixed", ["d", "e"], { agreement: "conflict" }),
    ],
  };
  const full = toLensReviewsView(row, "en");
  const preview = previewReviews(full);

  it("keeps only the overall verdict, without its details", () => {
    expect(preview.claims.map((c) => c.aspect)).toEqual(["overall"]);
    expect(preview.claims[0].details).toEqual([]);
  });

  it("sends only the sources the overall verdict cites", () => {
    expect(preview.sources.map((s) => s.id)).toEqual(["a"]);
  });

  it("counts the findings per group and names their aspects, never their text or lean", () => {
    expect(preview.locked).toEqual({
      groups: [
        { group: "image", count: 6, aspects: ["resolution_center", "bokeh", "flare", "vignetting", "color", "sunstar"] },
        { group: "focus", count: 2, aspects: ["manual_focus", "autofocus"] },
      ],
    });
    expect(full.locked).toBeUndefined();
  });
});
