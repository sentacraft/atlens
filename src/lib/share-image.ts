import { createContext, destroyContext, domToBlob, domToJpeg, domToPng } from "modern-screenshot";
import { detectBrowserShareEnv, tryNativeShare } from "@/lib/share-env";

interface RasterizeOptions {
  // 1280 is the long-axis threshold of the most aggressive IM compressors.
  maxWidth?: number;
  format?: "png" | "jpeg";
  quality?: number;
}

// iOS Safari refuses canvases over about 16.7 megapixels, which a long poster at 3x exceeds.
// https://pqina.nl/blog/canvas-area-exceeds-the-maximum-limit/
const MAX_PIXELS = 16_000_000;

const MAX_REDRAWS = 4;
const REDRAW_INTERVAL_MS = 200;

async function withPosterContext<T>(
  node: HTMLElement,
  opts: RasterizeOptions,
  render: (context: Awaited<ReturnType<typeof createContext<HTMLElement>>>) => Promise<T>,
): Promise<T> {
  // A lens image still loading would come out blank.
  await Promise.all([...node.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined)));
  await document.fonts?.ready;
  const naturalWidth = node.scrollWidth;
  const naturalHeight = node.scrollHeight;
  const cap = opts.maxWidth ?? Infinity;
  const scale = Math.min(3, cap / naturalWidth, Math.sqrt(MAX_PIXELS / (naturalWidth * naturalHeight)));
  // getBoundingClientRect() returns the transformed size inside a CSS transform.
  const context = await createContext(node, {
    scale,
    backgroundColor: "#ffffff",
    width: naturalWidth,
    height: naturalHeight,
    type: opts.format === "jpeg" ? "image/jpeg" : "image/png",
    quality: opts.format === "jpeg" ? (opts.quality ?? 0.92) : undefined,
    drawImageInterval: REDRAW_INTERVAL_MS,
    // WebKit paints images embedded in the SVG blank until they decode, so the library redraws;
    // left alone it redraws once per image, minutes on a phone for a 179-lens ladder.
    // https://github.com/qq15725/modern-screenshot/issues/173
    onCreateForeignObjectSvg: () => {
      context.drawImageCount = Math.min(context.drawImageCount, MAX_REDRAWS);
    },
  });
  try {
    return await render(context);
  } finally {
    destroyContext(context);
  }
}

export function rasterizePoster(node: HTMLElement, opts: RasterizeOptions = {}): Promise<Blob> {
  return withPosterContext(node, opts, (context) => domToBlob(context));
}

// iOS Safari and WeChat's WebView cannot long-press-save blob: URLs, so the lightbox shows a data: URL.
export function rasterizePosterDataUrl(node: HTMLElement, opts: RasterizeOptions = {}): Promise<string> {
  return withPosterContext(node, opts, (context) => (opts.format === "jpeg" ? domToJpeg(context) : domToPng(context)));
}

export function downloadBlob(blob: Blob, fileName: string, revokeDelayMs = 40_000): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = fileName;
  link.href = url;
  link.click();
  // Revoking right after click() can cancel the download in WebKit and Firefox.
  window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}

/**
 * Hands an image to the system share sheet, whose "Save Image" puts it in the photo library;
 * where files can't be shared, downloads it instead. Resolves false if the visitor cancels.
 */
export async function saveImage(src: string, fileName: string): Promise<boolean> {
  const env = detectBrowserShareEnv();
  const res = await fetch(src);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${src}: ${res.status}`);
  }
  const blob = await res.blob();
  const file = new File([blob], fileName, { type: blob.type });
  if (env.canNativeShareFile && navigator.canShare?.({ files: [file] })) {
    const outcome = await tryNativeShare({ files: [file] });
    if (outcome === "shared" || outcome === "aborted") {
      return outcome === "shared";
    }
  }
  downloadBlob(blob, fileName);
  return true;
}
