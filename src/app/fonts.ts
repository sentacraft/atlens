import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";

// GeistMono from `geist/font/mono` hardcodes preload: true; loading the same font file directly
// skips preloading mono on initial load while keeping the same variable and fallback stack.
const geistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  preload: false,
  adjustFontFallback: false,
  fallback: [
    "ui-monospace",
    "SFMono-Regular",
    "Roboto Mono",
    "Menlo",
    "Monaco",
    "Liberation Mono",
    "DejaVu Sans Mono",
    "Courier New",
    "monospace",
  ],
});

const sourceSerif4 = localFont({
  src: "../../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2",
  style: "normal",
  variable: "--font-source-serif-4",
});

export const fontClassName = `${GeistSans.variable} ${geistMono.variable} ${sourceSerif4.variable} font-sans antialiased`;
