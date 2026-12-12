import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import AskIrisEntry from "@/components/iris/AskIrisEntry";
import ApproxPrice from "@/components/price/ApproxPrice";
import AlternativesExpander from "@/components/lens/AlternativesExpander";
import AlternativeLensActions from "@/components/lens/AlternativeLensActions";
import {
  ALTERNATIVES_SHOWN,
  apertureDelta,
  findSameFocalAlternatives,
  focalDelta,
  focalSpan,
  lensKind,
  stopsText,
  weightDelta,
} from "@/lib/lens/alternatives";
import { focalRangeDisplay, lensDisplayName, lensSubtitleLine, primaryApertureDisplay, weightDisplay, brandLabel } from "@/lib/lens/format";
import { getLensImageUrl, lensImageStyle } from "@/lib/lens/image";
import type { Lens } from "@/lib/types";
import { lensPath } from "@/lib/url/routes";
import { ANCHORED_SECTION_CLS, PAGE_SECTION_CLS, SECTION_HEADING_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";

type T = Awaited<ReturnType<typeof getTranslations<"Alternatives">>>;
type BrandT = Awaited<ReturnType<typeof getTranslations<"Brands">>>;

const EXTRA_ROW_CLS = "hidden group-data-expanded/alternatives:grid";

// Shared parent grid tracks with per-row `subgrid` so numeric and action columns size to content
// while the lens column takes the remaining width, matching table auto-layout without `<tr>`.
const GRID_COLS_ZOOM = "grid-cols-[minmax(0,1fr)_fit-content(128px)_auto_auto_auto_auto]";
const GRID_COLS_PRIME = "grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]";
const EXTRA_ITEM_CLS = "hidden group-data-expanded/alternatives:flex";

function apertureNote(t: T, current: Lens, other: Lens): string | null {
  const delta = apertureDelta(current, other);
  if (!delta) {
    return null;
  }
  switch (delta.kind) {
    case "same":
      return t("same");
    case "constant":
      return t("constant");
    default:
      return t(delta.kind === "brighter" ? "faster" : "slower", {
        stops: stopsText(delta.thirds),
        plural: delta.thirds > 3 ? "yes" : "no",
      });
  }
}

function weightNote(t: T, current: Lens, other: Lens, { long }: { long: boolean }): string {
  const delta = weightDelta(current, other);
  switch (delta.kind) {
    case "same":
      return t(long ? "sameWeight" : "same");
    case "close":
      return t(long ? "closeWeight" : "close");
    default:
      return t(delta.kind, { grams: delta.grams });
  }
}

function focalNote(t: T, current: Lens, other: Lens): string | null {
  const { wider, longer } = focalDelta(current, other);
  const parts = [
    wider > 0 ? t("wider", { mm: wider }) : wider < 0 ? t("lessWide", { mm: -wider }) : null,
    longer > 0 ? t("longer", { mm: longer }) : longer < 0 ? t("shorter", { mm: -longer }) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(t("listSeparator")) : null;
}

function Valued({ value, note, nowrap }: { value: string; note: string | null; nowrap: boolean }) {
  return (
    <span className="flex flex-col">
      <span>{value}</span>
      {note && <span className={cn("text-xs text-zinc-500", nowrap ? "whitespace-nowrap" : "whitespace-normal")}>{note}</span>}
    </span>
  );
}

function LensName({ lens, brand, current }: { lens: Lens; brand: string; current?: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] uppercase tracking-[0.14em] text-zinc-500">
        {current && (
          <span className="shrink-0 rounded bg-zinc-900 px-1.5 text-[10px] leading-4 font-semibold tracking-normal whitespace-nowrap normal-case text-white">
            {current}
          </span>
        )}
        {lensSubtitleLine(brand, lens.series)}
      </span>
      <span className="font-semibold text-zinc-900">{lens.model}</span>
    </span>
  );
}

function Thumb({ lens, size, current = false }: { lens: Lens; size: "table" | "list"; current?: boolean }) {
  return (
    <span className={cn("relative shrink-0 overflow-hidden rounded-lg", current ? "bg-white" : "bg-zinc-50", size === "table" ? "size-10" : "size-12")}>
      <Image src={getLensImageUrl(lens.id)} alt="" fill sizes={size === "table" ? "40px" : "48px"} style={lensImageStyle} className="object-contain p-1" />
    </span>
  );
}

export default async function SameFocalAlternatives({ lens, lenses }: { lens: Lens; lenses: readonly Lens[] }) {
  const alternatives = findSameFocalAlternatives(lens, lenses);
  if (alternatives.length === 0) {
    return null;
  }

  const t = await getTranslations("Alternatives");
  const tBrand: BrandT = await getTranslations("Brands");
  const kind = lensKind(lens);
  const zoom = kind === "zoom";
  const name = lensDisplayName(brandLabel(tBrand, lens.brand), lens.series, lens.model);
  const span = focalSpan(zoom ? [lens] : [lens, ...alternatives]);
  const range = focalRangeDisplay(span.min, span.max);
  const hidden = alternatives.length - ALTERNATIVES_SHOWN;
  const aperture = (l: Lens) => primaryApertureDisplay(l) ?? "—";
  const weight = (l: Lens) => weightDisplay(l.weightG, "g") ?? "—";

  const headers = [
    t("columnLens"),
    ...(zoom ? [t("columnRange")] : []),
    t("columnAperture"),
    t("columnWeight"),
  ];
  const gridCols = zoom ? GRID_COLS_ZOOM : GRID_COLS_PRIME;
  const lensFeatures = (l: Lens) =>
    [
      t(l.af ? "autofocus" : "manualFocus"),
      ...(zoom && l.ois ? [t("stabilized")] : []),
      ...(l.wr ? [t(l.wr === "partial" ? "partlySealed" : "weatherSealed")] : []),
    ].join(" · ");
  const phoneNotes = (l: Lens) =>
    [
      ...(zoom ? [focalRangeDisplay(l.focalLengthMin, l.focalLengthMax)] : []),
      apertureDelta(lens, l)?.kind === "same" ? t("sameAperture") : apertureNote(t, lens, l) ?? aperture(l),
      weightNote(t, lens, l, { long: true }),
    ].join(" · ");

  const compareProps = (l: Lens) => ({
    lensId: l.id,
    lensName: lensDisplayName(brandLabel(tBrand, l.brand), l.series, l.model),
    currentId: lens.id,
    currentName: name,
  });

  const rows = (
    <>
      {/* A subgrid list, not a <table>: WebKit does not contain an `after:inset-0` stretched link
          inside a `position: relative` <tr> (bug 240961), so in Safari the link covers the whole page. */}
      <div className="hidden overflow-x-auto text-sm whitespace-nowrap lg:block">
        <ul className={cn("grid gap-x-4 text-zinc-700", gridCols)}>
          <li className="col-span-full grid grid-cols-subgrid bg-zinc-50 py-2.5 text-left text-xs text-zinc-500">
            {headers.map((label, idx) => (
              <span key={label} className={idx === 0 ? "pl-4" : undefined}>
                {label}
              </span>
            ))}
            <span>{t("columnPrice")}</span>
            <span className="pr-4">
              <span className="sr-only">{t("compare")}</span>
            </span>
          </li>
          <li className="col-span-full grid grid-cols-subgrid items-center border-t border-zinc-200 bg-zinc-100 py-3.5 font-semibold text-zinc-900 shadow-[inset_3px_0_0_var(--color-zinc-900)]">
            <span className="flex min-w-0 items-center gap-3 pl-4">
              <Thumb lens={lens} size="table" current />
              <span className="flex min-w-0 flex-col gap-0.5">
                <LensName lens={lens} brand={brandLabel(tBrand, lens.brand)} current={t("current")} />
                <span className="text-xs font-normal whitespace-normal text-zinc-500">{lensFeatures(lens)}</span>
              </span>
            </span>
            {zoom && <span>{focalRangeDisplay(lens.focalLengthMin, lens.focalLengthMax)}</span>}
            <span>{aperture(lens)}</span>
            <span>{weight(lens)}</span>
            <span><ApproxPrice pricing={lens.pricing} /></span>
            <span className="pr-4" />
          </li>
          <li className="col-span-full border-t border-zinc-200 bg-zinc-50 px-4 py-1.5 text-[11px] tracking-[0.08em] text-zinc-500">
            {t("comparedWith")}
          </li>
          {alternatives.map((l, index) => (
            <li
              key={l.id}
              className={cn(
                "group relative col-span-full grid grid-cols-subgrid items-center border-t border-zinc-100 py-3 transition-colors hover:bg-zinc-50",
                index >= ALTERNATIVES_SHOWN && EXTRA_ROW_CLS,
              )}
            >
              <Link href={lensPath(l)} prefetch={false} className="flex min-w-0 items-center gap-3 pl-4 after:absolute after:inset-0 after:content-['']">
                <Thumb lens={l} size="table" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <LensName lens={l} brand={brandLabel(tBrand, l.brand)} />
                  <span className="text-xs whitespace-normal text-zinc-500">{lensFeatures(l)}</span>
                </span>
              </Link>
              {zoom && <Valued value={focalRangeDisplay(l.focalLengthMin, l.focalLengthMax)} note={focalNote(t, lens, l)} nowrap={false} />}
              <Valued value={aperture(l)} note={apertureNote(t, lens, l)} nowrap />
              <Valued value={weight(l)} note={weightNote(t, lens, l, { long: false })} nowrap />
              <span><ApproxPrice pricing={l.pricing} /></span>
              <AlternativeLensActions {...compareProps(l)} className="justify-end pr-4" />
            </li>
          ))}
        </ul>
      </div>

      <ul className="text-sm lg:hidden">
        <li className="flex flex-col gap-1.5 bg-zinc-100 px-4 py-3 shadow-[inset_3px_0_0_var(--color-zinc-900)] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Thumb lens={lens} size="list" current />
            <div className="flex min-w-0 flex-col gap-0.5">
              <LensName lens={lens} brand={brandLabel(tBrand, lens.brand)} current={t("current")} />
              <span className="text-[13px] text-zinc-600">
                {[...(zoom ? [focalRangeDisplay(lens.focalLengthMin, lens.focalLengthMax)] : []), aperture(lens), weight(lens), lensFeatures(lens)].join(" · ")}
              </span>
            </div>
          </div>
          <div className="pl-[60px] sm:shrink-0 sm:pl-0">
            <ApproxPrice pricing={lens.pricing} />
          </div>
        </li>
        <li className="border-t border-zinc-200 bg-zinc-50 px-4 py-1.5 text-[11px] tracking-[0.08em] text-zinc-500">{t("comparedWith")}</li>
        {alternatives.map((l, index) => (
          <li
            key={l.id}
            className={cn(
              "group relative flex flex-col gap-2 border-t border-zinc-100 px-4 py-2.5 transition-colors hover:bg-zinc-50 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-3",
              index >= ALTERNATIVES_SHOWN && EXTRA_ITEM_CLS,
            )}
          >
            <Link href={lensPath(l)} prefetch={false} className="flex min-w-0 flex-1 items-center gap-3 after:absolute after:inset-0 after:content-['']">
              <Thumb lens={l} size="list" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <LensName lens={l} brand={brandLabel(tBrand, l.brand)} />
                <span className="text-[13px] text-zinc-600">{phoneNotes(l)}</span>
                <span className="text-[13px] text-zinc-500">{lensFeatures(l)}</span>
              </div>
            </Link>
            <div className="flex flex-wrap items-center justify-between gap-2 pl-[60px] sm:shrink-0 sm:flex-nowrap sm:justify-end sm:gap-3 sm:pl-0">
              <ApproxPrice pricing={l.pricing} />
              <AlternativeLensActions {...compareProps(l)} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <section id="same-focal" className={cn(PAGE_SECTION_CLS, ANCHORED_SECTION_CLS)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className={SECTION_HEADING_CLS}>{t(zoom ? "titleZoom" : "titlePrime")}</h2>
          <p className="text-[13px] text-zinc-500">
            {t(zoom ? "summaryZoom" : "summaryPrime", { count: alternatives.length, range })}
          </p>
        </div>
        <AskIrisEntry
          id="alternatives"
          label={t("askIris")}
          question={t(zoom ? "askIrisQuestionZoom" : "askIrisQuestionPrime", { name })}
          className="self-start sm:self-auto"
        />
      </div>
      <div className="overflow-hidden rounded-xl border border-zinc-200">
        {hidden > 0 ? (
          <AlternativesExpander showMoreLabel={t("showMore", { count: hidden })} showLessLabel={t("showLess")}>
            {rows}
          </AlternativesExpander>
        ) : (
          rows
        )}
      </div>
      <p className="text-xs text-zinc-500">{t("footnote")}</p>
    </section>
  );
}
