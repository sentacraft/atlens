import { describe, expect, it } from "vitest";
import type { NamespaceTranslator } from "@/i18n/translator";
import { buildTechnicalImageCaption, getTechnicalImageReadingNote } from "../technical-images";

const t: NamespaceTranslator<"LensDetail"> = ((key: string, values?: Record<string, string>) => {
  if (key === "opticalImages.mountBadge") {return `${values?.mount}-mount diagram`;}
  if (key === "opticalImages.geometrical") {return "Geometrical MTF";}
  if (key === "opticalImages.diffraction") {return "Diffraction MTF";}
  return key;
}) as NamespaceTranslator<"LensDetail">;

describe("technical image reading notes", () => {
  it.each([
    "Test aperture and MTF calculation method are not specified.",
    "Focal length, test aperture and MTF calculation method are not stated for these charts.",
    "测试光圈及MTF计算方式未注明。",
    "这组图表未单列焦段、测试光圈和 MTF 计算方式。",
    "这张光学结构图未单独注明适用卡口。",
  ])("omits missing-only notes: %s", (note) => {
    expect(getTechnicalImageReadingNote(note)).toBeUndefined();
  });

  it.each([
    ["Test aperture is not specified. Some axis labels are clipped in the original chart.", "Some axis labels are clipped in the original chart."],
    ["测试光圈未注明；原始图表的部分轴标题被截断。", "原始图表的部分轴标题被截断。"],
    ["At 1:1 magnification. Test aperture and MTF calculation method are not specified.", "At 1:1 magnification."],
    ["横轴为以度表示的视场角；未注明测试光圈。", "横轴为以度表示的视场角。"],
    ["The legend labels 10 lp and 30 lp without a per-length unit.", "The legend labels 10 lp and 30 lp without a per-length unit."],
    ["Spatial-frequency units and MTF calculation method are not specified.", "Spatial-frequency units and MTF calculation method are not specified."],
    ["首行图例写 F12.2，其他行写 F2.2/F8；频率单位未注明。", "首行图例写 F12.2，其他行写 F2.2/F8；频率单位未注明。"],
  ])("retains reading guidance: %s", (note, expected) => {
    expect(getTechnicalImageReadingNote(note)).toBe(expected);
  });
});

describe("buildTechnicalImageCaption", () => {
  it("omits same-mount badges and redundant prime focal lengths on single optical diagrams", () => {
    expect(buildTechnicalImageCaption({
      image: { id: "001", role: "optical-construction", focalLengthMm: 23, depictedMount: "X" },
      lensMount: "X",
      role: "optical-construction",
      multiple: false,
      t,
    })).toBeUndefined();
  });

  it("adds a cross-mount badge and reading note without repeating prime focal length on a single diagram", () => {
    expect(buildTechnicalImageCaption({
      image: {
        id: "001",
        role: "optical-construction",
        focalLengthMm: 35,
        depictedMount: "M",
        conditionsNote: "Leica M-mount optical diagram, shown for reference (not Fujifilm X-mount).",
      },
      lensMount: "X",
      role: "optical-construction",
      multiple: false,
      t,
    })).toEqual({
      badge: "M-mount diagram",
      primary: undefined,
      note: "Leica M-mount optical diagram, shown for reference (not Fujifilm X-mount).",
    });
  });

  it("joins MTF specs with method and retains focal length when a gallery has multiple diagrams", () => {
    expect(buildTechnicalImageCaption({
      image: {
        id: "001",
        role: "mtf",
        focalLengthMm: 10,
        spatialFrequency: { values: [10, 30], unit: "lp/mm" },
        apertureFNumbers: [2.8],
        mtfMethod: "geometrical",
        conditionsNote: "Test aperture is not specified. Horizontal axis is image height.",
      },
      lensMount: "X",
      role: "mtf",
      multiple: true,
      t,
    })).toEqual({
      badge: undefined,
      primary: "10mm · 10, 30 lp/mm · F2.8 · Geometrical MTF",
      note: "Horizontal axis is image height.",
    });

    expect(buildTechnicalImageCaption({
      image: { id: "002", role: "optical-construction", focalLengthMm: 23, depictedMount: "G" },
      lensMount: "G",
      role: "optical-construction",
      multiple: true,
      t,
    })).toEqual({
      badge: undefined,
      primary: "23mm",
      note: undefined,
    });
  });
});
