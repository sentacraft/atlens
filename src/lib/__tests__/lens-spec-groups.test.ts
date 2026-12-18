import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { buildSpecGroupLabels, buildSpecGroups, resolveSpecGroups, resolveSpecRow, rowPlainText } from "@/lib/lens/spec-groups";
import zh from "@/messages/zh.json";
import type { Lens } from "@/lib/types";

const labels = {
  groupOptics: "Optics",
  groupFocus: "Focus",
  groupStabilization: "Stabilization",
  groupPhysical: "Physical",
  groupFeatures: "Features",
  groupRelease: "Release",
  focalLength: "Focal Length",
  focalLengthEquiv: "35mm Equivalent",
  maxAperture: "Max Aperture",
  minAperture: "Min Aperture",
  maxTStop: "Max T-Stop",
  minTStop: "Min T-Stop",
  angleOfView: "Angle of View",
  angleOfViewEstNote: "Estimated",
  apertureBladeCount: "Aperture Blades",
  mtf: "MTF charts",
  lensConfiguration: "Lens Configuration",
  af: "AF",
  focusMotor: "Focus Motor",
  internalFocusing: "Internal Focusing",
  minFocusDist: "Min Focus Distance",
  maxMagnification: "Max Magnification",
  ois: "OIS",
  oisStops: (count: number) => `${count} stops`,
  weight: "Weight",
  dimensions: "Dimensions",
  filterSize: "Filter Size",
  wr: "WR",
  wrNoteYes: "Sealed at multiple points or throughout the barrel. Not waterproof.",
  wrNotePartial: "Limited sealing, such as a mount gasket alone. See the note next to “Partial”.",
  wrNoteNo: "No weather sealing. This includes lenses with only a water- or stain-repellent front coating.",
  apertureRing: "Aperture Ring",
  powerZoom: "Power Zoom",
  internalZoom: "Internal Zoom",
  releaseYear: "Release Year",
  releaseYearLabelNote: "For lenses available in multiple mounts, this is the year the Fujifilm X mount version was released.",
  yes: "Yes",
  no: "No",
  partial: "Partial",
  retracted: "Retracted",
  wide: "Wide",
  tele: "Tele",
  lc: {
    groups: "groups",
    elements: "elements",
    aspherical: "aspherical",
    ed: "ED",
    superEd: "Super ED",
    sld: "SLD",
    fld: "FLD",
    highRefractive: "HR",
    incl: "incl.",
  },
  tags: {
    cine: "Cine",
    anamorphic: "Anamorphic",
    tilt: "Tilt",
    shift: "Shift",
    macro: "Macro",
    ultra_macro: "Ultra Macro",
    fisheye: "Fisheye",
    probe: "Probe",
  },
  motorClass: {
    linear: "Linear",
    stepping: "Stepping",
    dc: "DC",
    other: "Other",
  },
} as const;

const valueLabels = {
  yes: "Yes",
  no: "No",
  partial: "Partial",
  unknown: "Unknown",
  missing: "—",
} as const;

function makeLens(overrides: Partial<Lens> = {}): Lens {
  return {
    id: "test-lens",
    brand: "fujifilm",
    mount: "X",
    model: "Test Lens",
    officialLinks: {},
    focalLengthMin: 18,
    focalLengthMax: 55,
    maxAperture: [2.8, 4],
    minAperture: 22,
    af: true,
    ois: false,
    wr: false,
    apertureRing: false,
    powerZoom: false,
    internalZoom: false,
    weightG: 187,
    diameterMm: 65,
    length: { mm: 70 },
    angleOfViewCalc: 30,
    searchAliases: { store: { en: "Test Lens" }, review: { en: "Test Lens" } },
    ...overrides,
  };
}

function getRow(label: string) {
  const row = buildSpecGroups(labels)
    .flatMap((group) => group.rows)
    .find((candidate) => candidate.label === label);

  expect(row).toBeDefined();
  return row!;
}

describe("dimensions notes", () => {
  it("shows the measurement basis with the dimensions", () => {
    const lens = makeLens({
      fieldNotes: { lengthMm: "Length excludes the mount." },
    });

    expect(resolveSpecRow(getRow("Dimensions"), lens)?.note).toBe("Length excludes the mount.");
  });

  it("shows the weight field note (e.g. Sony E reference mount) on the weight row", () => {
    const lens = makeLens({
      fieldNotes: { weightG: "Approximate weight for the Sony E-mount version." },
    });

    expect(resolveSpecRow(getRow("Weight"), lens)?.note).toBe(
      "Approximate weight for the Sony E-mount version."
    );
  });
});

describe("hidden legacy spec fields", () => {
  it("omits accessories and lensMaterial even when catalog data contains them, and drops empty Release group", () => {
    const lens = makeLens({
      lensMaterial: "Magnesium alloy",
      accessories: ["Lens hood", "Front cap"],
      releaseYear: undefined,
    });

    const resolved = resolveSpecGroups(buildSpecGroups(labels), lens);
    const rowLabels = resolved.flatMap((group) => group.rows.map((row) => row.label));

    expect(rowLabels).not.toContain("Accessories");
    expect(rowLabels).not.toContain("Body Material");
    expect(resolved.map((group) => group.label)).not.toContain("Release");
  });

  it("keeps the Release group when releaseYear is present", () => {
    const lens = makeLens({ releaseYear: 2024, accessories: ["Lens hood"] });
    const releaseGroup = resolveSpecGroups(buildSpecGroups(labels), lens).find(
      (group) => group.label === "Release"
    );

    expect(releaseGroup?.rows.map((row) => row.label)).toEqual(["Release Year"]);
  });
});

describe("rowPlainText", () => {
  it("includes secondary text for bool rows", () => {
    const lens = makeLens({ ois: true, oisStops: 5 });
    const row = getRow("OIS");

    expect(rowPlainText(resolveSpecRow(row, lens)!, valueLabels)).toBe("Yes\n5 stops");
  });

  it("localizes the OIS stop count in the Chinese spec rows", () => {
    const t = createTranslator({ locale: "zh", messages: zh, namespace: "LensDetail" });
    const row = buildSpecGroups(buildSpecGroupLabels(t)).flatMap((group) => group.rows)
      .find((candidate) => candidate.label === t("ois"))!;
    const lens = makeLens({ ois: true, oisStops: 5.5 });
    expect(rowPlainText(resolveSpecRow(row, lens)!, { ...valueLabels, yes: t("yes") })).toBe("有\n5.5 级");
  });

  it("serializes MFD with macro-first logic", () => {
    const lens = makeLens({
      minFocusDistance: {
        normal: { cm: 15, teleCm: 30 },
        macro: { cm: 12 },
      },
    });
    const row = getRow("Min Focus Distance");

    expect(rowPlainText(resolveSpecRow(row, lens)!, valueLabels)).toBe("12cm");
  });

  it("preserves primary and secondary text rows", () => {
    const lens = makeLens({
      diameterMm: 65,
      length: { mm: 71, variants: { retracted: 60, tele: 89 } },
    });
    const row = getRow("Dimensions");

    expect(rowPlainText(resolveSpecRow(row, lens)!, valueLabels)).toBe(
      "⌀65 × 71mm\nRetracted 60mm\nTele 89mm"
    );
  });
});
