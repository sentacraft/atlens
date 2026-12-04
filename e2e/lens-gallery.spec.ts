import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type CDPSession, type Locator, type Page } from "@playwright/test";
import type { Lens } from "../src/lib/types";

const publicAssets = JSON.parse(readFileSync(new URL("../src/data/public-assets.json", import.meta.url), "utf8")) as { assets: Record<string, { key: string }> };
const catalog = JSON.parse(readFileSync(new URL("../src/data/lenses.json", import.meta.url), "utf8")) as Lens[];
const LENS_ID = "viltrox-af-28mm-f45-x";
const LENS_PATH = `/en/lenses/x/${LENS_ID}`;
const PRIMARY = /viltrox-af-28mm-f45-x\.webp/;
const productImages = catalog.find(lens => lens.id === LENS_ID)!.images!.filter(image => image.role === "product");
const GALLERY_IMAGES = [PRIMARY, ...productImages.map(image => {
  const assetKey = publicAssets.assets[`lens-images/${LENS_ID}/${image.id}`].key;
  return new RegExp(`^https://[^/]+/${assetKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
})];
const SECOND_IMAGE = GALLERY_IMAGES[1];
const IMAGE_FIXTURE = fileURLToPath(new URL("../public/lenses/viltrox-af-28mm-f45-x.webp", import.meta.url));

test.beforeEach(async ({ page }) => {
  expect(GALLERY_IMAGES.length).toBeGreaterThan(1);
  for (const source of GALLERY_IMAGES.slice(1)) {
    await page.route(source, route => route.fulfill({ path: IMAGE_FIXTURE, contentType: "image/webp" }));
  }
});

async function expectSlide(viewport: Locator, source: RegExp) {
  const image = viewport.getByRole("img", { name: /.+/ });
  await expect(image).toHaveAttribute("src", source);
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  if (await viewport.getAttribute("data-slot") === "gallery-viewport") {
    const slide = viewport.locator('[data-slot="gallery-slide"][aria-hidden="false"]');
    await expect.poll(() => slide.evaluate(element => Math.abs(element.getBoundingClientRect().left - element.closest('[data-slot="gallery-viewport"]')!.getBoundingClientRect().left))).toBeLessThan(2);
  }
  if (await viewport.getAttribute("role") === "dialog") {
    const slide = viewport.locator('[data-slot="gallery-slide"][aria-hidden="false"]');
    await expect.poll(() => slide.evaluate(element => Math.abs(element.getBoundingClientRect().left - element.closest('[data-slot="gallery-track"]')!.getBoundingClientRect().left))).toBeLessThan(2);
  }
}

// Boxes are only meaningful once the dialog's opening scale has finished.
async function waitForOpen(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(element => element.getAnimations().length)).toBe(0);
}

async function mouseDrag(page: Page, viewport: Locator, reverse = false) {
  await viewport.scrollIntoViewIfNeeded();
  const box = (await viewport.boundingBox())!;
  const start = box.x + box.width * (reverse ? 0.2 : 0.8);
  const end = box.x + box.width * (reverse ? 0.8 : 0.2);
  const y = box.y + box.height / 2;
  await page.mouse.move(start, y);
  await page.mouse.down();
  await page.mouse.move(end, y, { steps: 10 });
  await page.mouse.up();
}

async function touchSwipe(session: CDPSession, viewport: Locator, reverse = false) {
  const box = (await viewport.boundingBox())!;
  const y = box.y + box.height / 2;
  const start = box.x + box.width * (reverse ? 0.2 : 0.8);
  const end = box.x + box.width * (reverse ? 0.8 : 0.2);
  const point = (x: number) => ({ x, y, id: 1 });
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(start)] });
  for (let step = 1; step <= 12; step++) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(start + (end - start) * step / 12)] });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test.describe("lens gallery native touch input", () => {
  test.use({ viewport: { width: 375, height: 900 }, isMobile: true, hasTouch: true });

  test("swipes both views", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Native touch injection uses Chromium's input protocol");
    await page.goto(LENS_PATH);
    const session = await page.context().newCDPSession(page);
    const trigger = page.getByRole("button", { name: "Enlarge product image" });
    await expectSlide(trigger, PRIMARY);
    await touchSwipe(session, trigger);
    await expectSlide(trigger, SECOND_IMAGE);
    await trigger.tap();
    const dialog = page.getByRole("dialog");
    await waitForOpen(dialog);
    await expectSlide(dialog, SECOND_IMAGE);
    await touchSwipe(session, dialog.getByRole("img", { name: /.+/ }), true);
    await expectSlide(dialog, PRIMARY);
    await dialog.getByRole("button", { name: "Close image viewer" }).tap();
    await expect(dialog).toHaveCount(0);
    await expectSlide(trigger, PRIMARY);
    await expect(trigger).toBeFocused();
    await session.detach();
  });
});

for (const width of [375, 1280]) {
  test.describe(`lens gallery at ${width}px`, { tag: "@local-only" }, () => {
    test.use({ viewport: { width, height: 900 }, isMobile: width < 640, hasTouch: width < 640 });

    test("keeps the selected image, scroll position, and focus after closing", async ({ page }) => {
      await page.goto(LENS_PATH);
      const trigger = page.getByRole("button", { name: "Enlarge product image" });
      await mouseDrag(page, trigger);
      await expectSlide(trigger, SECOND_IMAGE);
      const scrollY = await page.evaluate(() => window.scrollY);
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await waitForOpen(dialog);
      await expectSlide(dialog, SECOND_IMAGE);
      await page.keyboard.press("ArrowLeft");
      await expectSlide(dialog, PRIMARY);
      await dialog.getByRole("button", { name: "Close image viewer" }).click();
      await expect(dialog).toHaveCount(0);
      await expectSlide(trigger, PRIMARY);
      await expect(trigger).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
      await page.keyboard.press("Enter");
      await expectSlide(dialog, PRIMARY);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });

    test("only the desktop backdrop closes the gallery on a mouse click", async ({ page }) => {
      await page.goto(LENS_PATH);
      const trigger = page.getByRole("button", { name: "Enlarge product image" });
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await waitForOpen(dialog);

      const stage = (await dialog.locator('[data-slot="gallery-stage"]').boundingBox())!;
      await page.mouse.click(stage.x + 4, stage.y + 4);
      await expect(dialog).toBeVisible();
      await page.mouse.click(8, 450);
      if (width >= 640) {
        await expect(dialog).toHaveCount(0);
        await expect(trigger).toBeFocused();
      } else {
        await expect(dialog).toBeVisible();
      }
    });

    test("clicking the image toggles zoom, and switching or closing resets it", async ({ page }) => {
      await page.goto(LENS_PATH);
      const trigger = page.getByRole("button", { name: "Enlarge product image" });
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await waitForOpen(dialog);
      await expectSlide(dialog, PRIMARY);
      if (width >= 640) {
        const stage = dialog.locator('[data-slot="gallery-stage"]');
        await mouseDrag(page, stage);
        await expectSlide(dialog, SECOND_IMAGE);
        await expect(dialog).toHaveAttribute("data-zoomed", "false");
        await mouseDrag(page, stage, true);
        await expectSlide(dialog, PRIMARY);
      }
      const image = dialog.getByRole("img", { name: /.+/ });
      // Phones zoom on double tap. The pause keeps one pair of taps from joining the next.
      async function toggle() {
        if (width >= 640) {return image.click();}
        await page.waitForTimeout(300);
        await image.tap();
        await image.tap();
      }

      await toggle();
      await expect(dialog).toHaveAttribute("data-zoomed", "true");
      await toggle();
      await expect(dialog).toHaveAttribute("data-zoomed", "false");
      await toggle();
      await expect(dialog).toHaveAttribute("data-zoomed", "true");
      await page.keyboard.press("ArrowRight");
      await expectSlide(dialog, SECOND_IMAGE);
      await expect(dialog).toHaveAttribute("data-zoomed", "false");
      await toggle();
      await expect(dialog).toHaveAttribute("data-zoomed", "true");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await trigger.click();
      await expect(dialog).toHaveAttribute("data-zoomed", "false");
    });

    test("side arrows stay clear of the image", async ({ page }) => {
      test.skip(width < 640, "Phones page with the arrows beside the counter");
      await page.goto(LENS_PATH);
      await page.getByRole("button", { name: "Enlarge product image" }).click();
      const dialog = page.getByRole("dialog");
      await waitForOpen(dialog);
      await expectSlide(dialog, PRIMARY);
      if (width >= 640) {
        const stage = dialog.locator('[data-slot="gallery-stage"]');
        await mouseDrag(page, stage);
        await expectSlide(dialog, SECOND_IMAGE);
        await expect(dialog).toHaveAttribute("data-zoomed", "false");
        await mouseDrag(page, stage, true);
        await expectSlide(dialog, PRIMARY);
      }
      const image = dialog.getByRole("img", { name: /.+/ });
      const [previous, next] = [0, 1].map(i => dialog.locator('[data-slot="gallery-side-arrow"]').nth(i));
      await expect(previous).toBeDisabled();
      const previousBox = (await previous.boundingBox())!;
      const nextBox = (await next.boundingBox())!;
      expect(previousBox.width).toBe(44);
      expect(previousBox.height).toBe(44);

      for (const [position, source] of GALLERY_IMAGES.entries()) {
        if (position > 0) {await next.click();}
        await expectSlide(dialog, source);
        const imageBox = (await image.boundingBox())!;
        expect(previousBox.x + previousBox.width).toBeLessThanOrEqual(imageBox.x);
        expect(nextBox.x).toBeGreaterThanOrEqual(imageBox.x + imageBox.width);
        expect((await previous.boundingBox())!.x).toBe(previousBox.x);
        expect((await next.boundingBox())!.x).toBe(nextBox.x);
      }
      await expect(next).toBeDisabled();
      await expect(previous).toBeEnabled();
    });

    for (const id of ["sgimage-mf-18mm-f63-aps-c-ultra-slim-pancake-lens-x", "fujifilm-xf-33mmf14-r-lm-wr-x", "fujifilm-xf-150-600mmf56-8-r-lm-ois-wr-x"]) {
      test(`${id}: image is centred between the header and footer`, async ({ page }) => {
        await page.goto(`/en/lenses/x/${id}`);
        await page.getByRole("button", { name: "Enlarge product image" }).click();
        await expectCentred(page.getByRole("dialog"));
      });
    }

    test("an MTF chart is centred between the header and footer", async ({ page }) => {
      await page.goto("/en/lenses/x/sgimage-mf-7p5mm-f28-aps-c-fisheye-lens-x");
      await page.getByRole("button", { name: /^Open image:/ }).first().click();
      await expectCentred(page.getByRole("dialog"));
    });
  });
}

async function expectCentred(dialog: Locator) {
  await waitForOpen(dialog);
  const image = dialog.getByRole("img", { name: /.+/ });
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(image).toHaveCSS("object-fit", "contain");
  const box = (await image.boundingBox())!;
  const header = (await dialog.locator('[data-slot="gallery-header"]').boundingBox())!;
  const stage = (await dialog.locator('[data-slot="gallery-stage"]').boundingBox())!;
  const footer = dialog.locator('[data-slot="gallery-footer"]');
  // A single image without a caption has no footer; the stage then ends the card.
  const bottom = await footer.count() ? (await footer.boundingBox())!.y : stage.y + stage.height;
  const topGap = box.y - (header.y + header.height);
  const bottomGap = bottom - (box.y + box.height);
  expect(topGap).toBeGreaterThanOrEqual(0);
  expect(bottomGap).toBeGreaterThanOrEqual(0);
  expect(Math.abs(topGap - bottomGap)).toBeLessThanOrEqual(4);
}

test("eight-image phone gallery stays in bounds and scrolls to the selected thumbnail", { tag: "@local-only" }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/en/lenses/x/sgimage-af-35mmf14-x");
  const trigger = page.getByRole("button", { name: "Enlarge product image" });
  await expect(trigger.locator('[data-slot="gallery-count"]')).toHaveText("1 / 8");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const last = dialog.getByRole("button", { name: "Product image 8", exact: true });
  await waitForOpen(dialog);
  for (let i = 2; i <= 8; i++) {
    await dialog.getByRole("button", { name: "Next image", exact: true }).click();
    await expect(dialog.getByText(`${i} / 8`, { exact: true })).toBeVisible();
  }
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => last.evaluate(element => {
    const rail = element.parentElement!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return box.left >= rail.left && box.right <= rail.right;
  })).toBe(true);
  await expect(dialog.getByText("8 / 8", { exact: true })).toBeVisible();
});
