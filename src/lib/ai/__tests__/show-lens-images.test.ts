import { describe, expect, it, vi } from "vitest";
import type { Lens, LensImageAsset, Mount } from "@/lib/types";
import { lensRef } from "../lens-ref";
import { buildLensTools, type ToolData } from "../tools";

function makeLens(id: string, mount: Mount, overrides: Partial<Lens> = {}): Lens {
  return {
    id,
    brand: "fujifilm",
    mount,
    model: id,
    officialLinks: {},
    focalLengthMin: 35,
    focalLengthMax: 35,
    maxAperture: 1.4,
    minAperture: 16,
    af: true,
    ois: false,
    wr: false,
    apertureRing: false,
    powerZoom: false,
    internalZoom: false,
    weightG: 200,
    diameterMm: 60,
    length: { mm: 50 },
    angleOfViewCalc: 44,
    searchAliases: { store: { en: id }, review: { en: id } },
    ...overrides,
  };
}

const mtf = (id: string, extra: Partial<LensImageAsset> = {}): LensImageAsset => ({
  id,
  role: "mtf",
  spatialFrequency: { values: [15, 45], unit: "lines/mm" },
  mtfMethod: "diffraction",
  ...extra,
});

const FIXTURE_X: Lens[] = [
  makeLens("fixture-prime-x", "X", {
    images: [
      { id: "001", role: "product" },
      { id: "002", role: "product" },
      mtf("003", { apertureFNumbers: [1.4] }),
      { id: "004", role: "optical-construction" },
    ],
  }),
  makeLens("fixture-unlabeled-x", "X", {
    brand: "third-party",
    images: [{ id: "001", role: "mtf" }],
  }),
  makeLens("fixture-compare-x", "X", {
    focalLengthMin: 16,
    focalLengthMax: 80,
    maxAperture: 4,
    images: [mtf("001", { apertureFNumbers: [4], focalLengthMm: 16 })],
  }),
  makeLens("fixture-unrecalled-x", "X", {
    images: [mtf("001", { apertureFNumbers: [1.2] })],
  }),
];

const FIXTURE_G: Lens[] = [
  makeLens("fixture-zoom-g", "G", {
    focalLengthMin: 35,
    focalLengthMax: 70,
    maxAperture: [4.5, 5.6],
    images: [
      mtf("001", { focalLengthMm: 35, apertureFNumbers: [4.5] }),
      mtf("002", { focalLengthMm: 35, apertureFNumbers: [8] }),
      mtf("003", { focalLengthMm: 35, apertureFNumbers: [11] }),
      mtf("004", { focalLengthMm: 70, apertureFNumbers: [5.6] }),
      mtf("005", { focalLengthMm: 70, apertureFNumbers: [8] }),
      mtf("006", { focalLengthMm: 70, apertureFNumbers: [11] }),
    ],
  }),
];

vi.mock("@/lib/lens/data", () => ({
  getLensesByMount: (mount: Mount) => (mount === "G" ? FIXTURE_G : FIXTURE_X),
}));

vi.mock("@/lib/lens/image", () => ({
  getLensImageUrl: (lensId: string, imageId?: string) => `https://img.test/${lensId}/${imageId ?? "primary"}.webp`,
  hasPrimaryLensImage: () => true,
}));

const GUEST: ToolData = {
  favorites: async () => null,
  gear: async () => ({ known: false, reason: "guest" }),
  reviews: async () => new Map(),
  reviewCounts: async () => new Map(),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (tool: { execute?: (...args: any[]) => any }, input: unknown) => tool.execute!(input, {});

describe("showLensImages", () => {
  const ref = lensRef("fixture-prime-x");
  const unknownRef = lensRef("fixture-unlabeled-x");
  const imageTool = () => buildLensTools("X", "en", (brand) => brand, GUEST, new Set([ref, unknownRef])).showLensImages;

  it("keeps lensDetails to specs: no images input and no image output", () => {
    const lookup = buildLensTools("X", "en", (brand) => brand, GUEST, new Set([ref]));
    const output = run(lookup.lensDetails, { lenses: [{ ref, images: [{ role: "mtf" }] }] });
    expect(output).not.toHaveProperty("displayImages");
    expect(output).not.toHaveProperty("readRefs");
    expect(output.lenses[0]).not.toHaveProperty("images");
    expect(JSON.stringify(lookup.lensDetails.inputSchema)).not.toContain("images");
  });

  it("sends the pixels of every displayed image to the model", async () => {
    const input = { lenses: [
      { ref, images: [{ role: "mtf" as const, apertureFNumber: 1.4 }, { role: "optical-construction" as const }] },
      { ref: unknownRef, images: [] },
    ] };
    const tool = imageTool();
    const output = await tool.execute!(input, {} as never);
    if (!("displayImages" in output)) {throw new Error("Expected a synchronous result");}
    expect(output).not.toHaveProperty("readRefs");
    expect(output.displayImages.map(({ lensRef, image }) => [lensRef, image.role])).toEqual([[ref, "mtf"], [ref, "optical-construction"]]);
    const projected = await tool.toModelOutput!({ toolCallId: "images", input, output });
    if (projected.type !== "content") {throw new Error("Expected vision content");}
    const summary = projected.value[0];
    if (summary.type !== "text") {throw new Error("Expected image metadata before pixels");}
    expect(JSON.parse(summary.text)).toMatchObject({
      presentation: { galleries: output.displayImages.map(({ lensRef, imageRef, image }) => ({
        lensRef, role: image.role, preview: imageRef, imageCount: 1,
      })) },
      imagesForReading: output.displayImages.map(({ imageRef }) => imageRef),
      mtfNote: expect.stringContaining("Read a chart only from curves you can make out"),
    });
    expect(projected.value.filter((part) => part.type === "file")).toEqual(output.displayImages.map(({ src }) => expect.objectContaining({
      data: { type: "url", url: new URL(src) }, providerOptions: { deepseek: { imageDetail: "original" }, openai: { imageDetail: "high" } },
    })));
  });

  it("shows and reads every product photo of a requested lens", () => {
    const output = run(imageTool(), { lenses: [{ ref, images: [{ role: "product" }] }] });
    expect(output.displayImages.length).toBeGreaterThan(0);
    expect(output.displayImages.every(({ image }: { image: { role: string } }) => image.role === "product")).toBe(true);
  });

  it("displays and reads every eligible MTF chart", async () => {
    const zoom = lensRef("fixture-zoom-g");
    const gfx = buildLensTools("G", "en", (brand) => brand, GUEST, new Set([zoom]));
    const input = { lenses: [{ ref: zoom, images: [{ role: "mtf" as const }] }] };
    const result = run(gfx.showLensImages, input);
    expect(result.displayImages).toHaveLength(6);
    const filtered = run(gfx.showLensImages, { lenses: [{ ref: zoom, images: [{ role: "mtf", focalLengthMm: 70 }] }] });
    expect(filtered.displayImages).toHaveLength(3);
    expect(filtered.displayImages.every((entry: { image: { focalLengthMm: number } }) => entry.image.focalLengthMm === 70)).toBe(true);
    const projected = await gfx.showLensImages.toModelOutput!({ toolCallId: "images", input, output: result });
    if (projected.type !== "content" || projected.value[0].type !== "text") {throw new Error("Expected vision content");}
    expect(JSON.parse(projected.value[0].text)).toMatchObject({
      presentation: { galleries: [{ lensRef: zoom, role: "mtf", imageCount: 6 }] },
      imagesForReading: result.displayImages.map(({ imageRef }: { imageRef: string }) => imageRef),
    });
    expect(projected.value.filter((part) => part.type === "file")).toHaveLength(6);
  });

  it("does not pass unlabeled charts off as matching a requested aperture", () => {
    const output = run(imageTool(), { lenses: [{ ref: unknownRef, images: [{ role: "mtf", apertureFNumber: 1.4 }] }] });
    expect(output.displayImages).toHaveLength(1);
    const image = output.displayImages[0].imageRef;
    expect(output.lenses[0].imageResults).toEqual([expect.objectContaining({
      status: "conditions-unconfirmed", selected: [image], unconfirmed: [image], note: expect.stringContaining("do not present them as matching"),
    })]);
  });

  it("does not substitute a chart with a known different aperture", () => {
    const output = run(imageTool(), { lenses: [{ ref, images: [{ role: "mtf", apertureFNumber: 16 }] }] });
    expect(output.displayImages).toEqual([]);
    expect(output.lenses[0].imageResults).toMatchObject([{ status: "no-match" }]);
  });

  it("lists a lens's available images and refuses a ref the turn never recalled", () => {
    const output = run(imageTool(), { lenses: [{ ref, images: [{ role: "mtf" }] }] });
    expect(output.lenses[0].images).toEqual(expect.arrayContaining([expect.objectContaining({ role: "mtf" })]));
    expect(() => run(imageTool(), { lenses: [{ ref: lensRef("fixture-unrecalled-x"), images: [{ role: "mtf" }] }] })).toThrow(/was not returned/);
  });

  it("adds an MTF comparability grade for two lenses' charts", async () => {
    const compareRef = lensRef("fixture-compare-x");
    const both = buildLensTools("X", "en", (brand) => brand, GUEST, new Set([ref, compareRef])).showLensImages;
    const input = { lenses: [{ ref, images: [{ role: "mtf" as const }] }, { ref: compareRef, images: [{ role: "mtf" as const }] }] };
    const output = run(both, input);
    const projected = await both.toModelOutput!({ toolCallId: "images", input, output });
    if (projected.type !== "content" || projected.value[0].type !== "text") {throw new Error("Expected vision content");}
    expect(JSON.parse(projected.value[0].text).mtfGroups).toMatchObject([{ level: expect.any(String), caveats: expect.any(Array), rule: expect.any(String) }]);
  });
});
