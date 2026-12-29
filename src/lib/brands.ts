import brandsData from "@/data/brands.json";
import type { Lens } from "@/lib/types";

/** A brand's own page: every photo lens it makes for the mount, with hand-written copy. */
export interface BrandInfo {
  slug: string;
  description: { en: string; zh: string };
  shortDescription: { en: string; zh: string };
}

export interface BrandLogoSpec {
  src: string;
  cardDesktopHeight: number;
  cardMobileHeight: number;
  headerHeight: number;
  hasColor: boolean;
}

// Heights are optically calibrated per logo's stroke weight and aspect ratio so cards read with equal visual weight.
const BRAND_LOGOS: Record<string, BrandLogoSpec> = {
  fujifilm: { src: "/brands/fujifilm.svg", cardDesktopHeight: 18, cardMobileHeight: 15, headerHeight: 24, hasColor: true },
  "7artisans": { src: "/brands/7artisans.png", cardDesktopHeight: 20, cardMobileHeight: 17, headerHeight: 26, hasColor: true },
  ttartisan: { src: "/brands/ttartisan.png", cardDesktopHeight: 15, cardMobileHeight: 13, headerHeight: 20, hasColor: false },
  viltrox: { src: "/brands/viltrox.png", cardDesktopHeight: 17, cardMobileHeight: 14, headerHeight: 22, hasColor: false },
  brightinstar: { src: "/brands/brightinstar.png", cardDesktopHeight: 15, cardMobileHeight: 13, headerHeight: 19, hasColor: false },
  sgimage: { src: "/brands/sgimage.png", cardDesktopHeight: 20, cardMobileHeight: 17, headerHeight: 26, hasColor: false },
  sigma: { src: "/brands/sigma.svg", cardDesktopHeight: 20, cardMobileHeight: 17, headerHeight: 26, hasColor: false },
  laowa: { src: "/brands/laowa.svg", cardDesktopHeight: 18, cardMobileHeight: 15, headerHeight: 24, hasColor: true },
  meike: { src: "/brands/meike.png", cardDesktopHeight: 18, cardMobileHeight: 15, headerHeight: 24, hasColor: true },
  sirui: { src: "/brands/sirui.png", cardDesktopHeight: 19, cardMobileHeight: 16, headerHeight: 25, hasColor: true },
  voigtlander: { src: "/brands/voigtlander.svg", cardDesktopHeight: 25, cardMobileHeight: 21, headerHeight: 32, hasColor: false },
  tamron: { src: "/brands/tamron.svg", cardDesktopHeight: 17, cardMobileHeight: 14, headerHeight: 22, hasColor: true },
  thypoch: { src: "/brands/thypoch.svg", cardDesktopHeight: 24, cardMobileHeight: 20, headerHeight: 30, hasColor: false },
  zeiss: { src: "/brands/zeiss.svg", cardDesktopHeight: 30, cardMobileHeight: 26, headerHeight: 40, hasColor: true },
};

export const BRANDS: BrandInfo[] = Object.entries(brandsData).map(([slug, copy]) => ({ slug, ...copy }));

export function getBrandInfo(slug: string): BrandInfo | undefined {
  return BRANDS.find((brand) => brand.slug === slug);
}

export function getBrandLogo(slug: string): BrandLogoSpec | undefined {
  return Object.hasOwn(BRAND_LOGOS, slug) ? BRAND_LOGOS[slug] : undefined;
}

/** The lenses a brand page lists: the same photo lenses the charts use, cine lenses left out. */
export function getBrandLenses(lenses: Lens[], brand: string): Lens[] {
  return lenses.filter((lens) => lens.brand === brand && !lens.isCine);
}
