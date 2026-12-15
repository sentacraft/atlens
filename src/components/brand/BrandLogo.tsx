import type { CSSProperties } from "react";
import { getBrandLogo } from "@/lib/brands";
import { cn } from "@/lib/utils";

interface Props {
  brand: string;
  variant: "card" | "header";
  className?: string;
}

export default function BrandLogo({ brand, variant, className }: Props) {
  const logo = getBrandLogo(brand);
  if (!logo) {
    return null;
  }

  if (variant === "header") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Mixed official SVGs and 2x PNGs scaled by optically calibrated CSS height.
      <img
        src={logo.src}
        alt=""
        aria-hidden="true"
        decoding="async"
        style={{ height: `${logo.headerHeight}px` }}
        className={cn("block w-auto max-w-[220px] object-contain", className)}
      />
    );
  }

  const cardVars = {
    "--brand-logo-h-mob": `${logo.cardMobileHeight}px`,
    "--brand-logo-h-desk": `${logo.cardDesktopHeight}px`,
  } as CSSProperties;

  return (
    // eslint-disable-next-line @next/next/no-img-element -- Mixed official SVGs and 2x PNGs scaled by optically calibrated CSS height.
    <img
      src={logo.src}
      alt=""
      aria-hidden="true"
      decoding="async"
      style={cardVars}
      className={cn(
        "block h-[var(--brand-logo-h-mob)] w-auto max-w-full object-contain sm:h-[var(--brand-logo-h-desk)]",
        logo.hasColor && "transition-[filter] duration-200 [filter:brightness(0)_opacity(0.91)] [@media(hover:hover)]:group-hover:[filter:none]",
        className,
      )}
    />
  );
}
