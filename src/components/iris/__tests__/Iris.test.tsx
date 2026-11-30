// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { IRIS_NAV } from "@/config/iris-config";
import Iris from "../Iris";

afterEach(cleanup);

describe("Iris SVG def ids", () => {
  it("scopes clipPath and mask ids per instance even when two instances share a uid", () => {
    const { container } = render(
      <>
        <Iris config={IRIS_NAV} uid="entry-browse" size={16} />
        <Iris config={IRIS_NAV} uid="entry-browse" size={16} />
      </>,
    );

    const svgs = Array.from(container.querySelectorAll("svg"));
    expect(svgs).toHaveLength(2);

    const clipPaths = Array.from(container.querySelectorAll("clipPath"));
    expect(clipPaths).toHaveLength(2);

    const clipIds = clipPaths.map((el) => el.getAttribute("id") ?? "");
    expect(new Set(clipIds).size).toBe(2);
    for (const id of clipIds) {
      expect(id).toBeTruthy();
      expect(id).not.toContain(":");
    }

    const allMaskIds: string[] = [];
    for (const svg of svgs) {
      const ownClipId = svg.querySelector("clipPath")?.getAttribute("id");
      const clippedGroup = svg.querySelector("g[clip-path]");
      expect(ownClipId).toBeTruthy();
      expect(clippedGroup?.getAttribute("clip-path")).toBe(`url(#${ownClipId})`);

      const ownMaskIds = Array.from(svg.querySelectorAll("mask")).map(
        (el) => el.getAttribute("id") ?? "",
      );
      expect(ownMaskIds).toHaveLength(IRIS_NAV.N);
      allMaskIds.push(...ownMaskIds);

      const maskedGroups = Array.from(svg.querySelectorAll("g[mask]"));
      expect(maskedGroups).toHaveLength(IRIS_NAV.N);
      for (const group of maskedGroups) {
        const maskUrl = group.getAttribute("mask") ?? "";
        const referencedId = maskUrl.slice("url(#".length, -")".length);
        expect(ownMaskIds).toContain(referencedId);
      }
    }

    expect(allMaskIds).toHaveLength(2 * IRIS_NAV.N);
    expect(new Set(allMaskIds).size).toBe(2 * IRIS_NAV.N);
  });
});
