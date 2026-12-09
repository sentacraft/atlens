import { test, expect } from "@playwright/test";
import { openSecondaryFilters } from "./helpers";

test("custom focal lengths match nearby primes and survive history and reload", { tag: "@local-only" }, async ({ page }) => {
  await page.goto("/en/lenses/x/browse?filter-test=preserved");
  await page.getByRole("button", { name: "Match a focal length", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Custom focal length" });
  await input.fill("27");
  await input.press("Enter");
  await expect(page).toHaveURL(/fmm=27&fr=actual/);
  const prime = page.locator('a[href$="/fujifilm-xf-27mmf28-r-wr-x"]');
  await expect(prime).toHaveCount(1);
  await expect(page.locator('a[href$="/fujifilm-xf-23mmf2-r-wr-x"]')).toHaveCount(0);

  await page.getByRole("button", { name: "Covering 27mm Actual", exact: true }).click();
  await page.getByRole("radio", { name: /^Equiv/ }).click();
  await expect(input).toHaveValue("27");
  await input.fill("40");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page).toHaveURL(/fmm=40&fr=equivalent/);
  await expect(prime).toHaveCount(1);
  await page.goBack();
  const chip = page.getByRole("button", { name: "Covering 27mm Actual", exact: true });
  await expect(chip).toBeVisible();
  await page.reload();
  await expect(prime).toHaveCount(1);
  await chip.click();
  await expect(input).toHaveValue("27");
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);

  await page.getByRole("button", { name: /^Standard/ }).click();
  await expect(page.getByRole("button", { name: "Match a focal length", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/fc=standard/);
  expect(new URL(page.url()).searchParams.has("fmm")).toBe(false);
  expect(new URL(page.url()).searchParams.get("filter-test")).toBe("preserved");
});

test("coverage editor shows every option on open, applies and clears, and never writes a draft to the URL", { tag: "@local-only" }, async ({ page }) => {
  await page.goto("/en/lenses/x/browse?b=fujifilm");
  const idle = page.getByRole("button", { name: "Match a focal length", exact: true });
  const input = page.getByRole("textbox", { name: "Custom focal length" });
  const focal = page.getByRole("group", { name: "Focal length", exact: true });
  await idle.click();
  await expect(input).toBeFocused();
  await expect(page.getByRole("radiogroup", { name: "Focal length convention" }).getByRole("radio")).toHaveCount(2);
  await expect(page.getByText("Matches primes and zooms covering this focal length, with ~5% tolerance.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(idle).toBeFocused();
  await expect(page).toHaveURL(/\?b=fujifilm$/);

  await idle.click();
  await input.fill("27");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(focal.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "false");
  const chip = page.getByRole("button", { name: "Covering 27mm Actual", exact: true });
  await expect(chip).toBeVisible();
  const geometry = await chip.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    radius: parseFloat(getComputedStyle(element).borderRadius),
  }));
  expect(geometry.height).toBe(36);
  expect(geometry.radius).toBeGreaterThanOrEqual(18);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await chip.click();
  await expect(input).toHaveValue("27");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(input).toHaveCount(0);
  await expect(idle).toBeVisible();
  await expect(focal.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\?b=fujifilm$/);
});

test("coverage chip follows focal presets and stays one unbroken control", { tag: "@local-only" }, async ({ page }) => {
  for (const query of ["b=fujifilm", "b=fujifilm&fmm=40&fr=equivalent"]) {
    await page.goto(`/en/lenses/x/browse?${query}`);
    const focal = page.getByRole("group", { name: "Focal length", exact: true });
    const control = page.getByRole("button", { name: query.includes("fmm=") ? "Covering 40mm Equiv." : "Match a focal length", exact: true });
    await expect(control).toBeVisible();
    await expect(focal.getByRole("button", { name: /^Standard/ })).toBeVisible();
    const bounds = await control.boundingBox();
    const groupBounds = await focal.boundingBox();
    expect(bounds).not.toBeNull();
    expect(groupBounds).not.toBeNull();
    expect(bounds!.height).toBe(36);
    expect(bounds!.x).toBeGreaterThanOrEqual(groupBounds!.x);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(groupBounds!.x + groupBounds!.width + 1);
    if ((page.viewportSize()?.width ?? 1280) >= 1024) {
      const last = await focal.getByRole("button", { name: /^Super Tele/ }).boundingBox();
      expect(bounds!.y > last!.y + 1 || (Math.abs(bounds!.y - last!.y) <= 1 && bounds!.x >= last!.x + last!.width)).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test("aperture and custom weight limits persist and reset together", { tag: "@local-only" }, async ({ page }) => {
  await page.goto("/en/lenses/x/browse");
  await openSecondaryFilters(page);
  await page.getByRole("button", { name: "Max aperture", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "F2.8 or faster", exact: true }).click();
  await page.getByRole("button", { name: "Weight limit", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Custom…", exact: true }).click();
  const weight = page.getByRole("textbox", { name: "Maximum lens weight in grams" });
  await weight.fill("310");
  await weight.press("Enter");
  await expect(page).toHaveURL(/ap=2.8&w=310/);
  await expect(page.locator('a[href$="/fujifilm-xf-18-55mmf28-4-r-lm-ois-x"]')).toHaveCount(1);
  await expect(page.locator('a[href$="/fujifilm-xf-16-55mmf28-r-lm-wr-ii-x"]')).toHaveCount(0);
  await page.reload();
  await openSecondaryFilters(page);
  await expect(weight).toHaveValue("310");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(weight).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Weight limit", exact: true })).toHaveText("No limit");
  expect(new URL(page.url()).search).toBe("");
});

test("filter menus share pill geometry and leave room after the chevron", { tag: "@local-only" }, async ({ page }) => {
  await page.goto("/en/lenses/x/browse");
  await openSecondaryFilters(page);
  for (const name of ["Max aperture", "Weight limit"]) {
    const trigger = page.getByRole("button", { name, exact: true });
    const dimensions = await trigger.evaluate((element) => {
      const styles = getComputedStyle(element);
      const arrow = element.querySelector("svg")!;
      const rect = element.getBoundingClientRect();
      const arrowRect = arrow.getBoundingClientRect();
      return { height: rect.height, radius: parseFloat(styles.borderRadius), rightInset: rect.right - arrowRect.right };
    });
    expect(dimensions.height).toBe(36);
    expect(dimensions.radius).toBeGreaterThanOrEqual(18);
    expect(dimensions.rightInset).toBeGreaterThanOrEqual(14);
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("phone limit filters share a row without a persistent aperture note", { tag: "@local-only" }, async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 640, "Phone layout only");
  await page.goto("/en/lenses/x/browse?b=fujifilm");
  await openSecondaryFilters(page);
  const aperture = await page.getByRole("button", { name: "Max aperture", exact: true }).boundingBox();
  const weight = await page.getByRole("button", { name: "Weight limit", exact: true }).boundingBox();
  expect(aperture).not.toBeNull();
  expect(weight).not.toBeNull();
  expect(Math.abs(aperture!.y - weight!.y)).toBeLessThanOrEqual(1);
  expect(weight!.x).toBeGreaterThan(aperture!.x);
  await expect(page.getByText("Variable-aperture zooms use the wide-end value.", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("phone filter actions use two left-aligned rows", { tag: "@local-only" }, async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 640, "Phone layout only");
  await page.goto("/en/lenses/x/browse?b=fujifilm&ap=2.8");
  const toggle = page.getByRole("button", { name: /more filters/i });
  const assist = page.getByRole("button", { name: "Pick for my filters", exact: true });
  await expect(assist).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
  const toggleBox = await toggle.boundingBox();
  const assistBox = await assist.boundingBox();
  expect(toggleBox).not.toBeNull();
  expect(assistBox).not.toBeNull();
  expect(Math.abs(assistBox!.x - toggleBox!.x)).toBeLessThanOrEqual(1);
  expect(assistBox!.y).toBeGreaterThanOrEqual(toggleBox!.y + toggleBox!.height);
});
