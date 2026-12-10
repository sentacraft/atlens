import { SITE } from "@/config/site";
import type { BreakdownNode } from "@/lib/analytics/breakdown";
import { getAllLenses } from "@/lib/lens/data";
import { lensDisplayName } from "@/lib/lens/format";

let lensNameCache: Map<string, string> | null = null;

function lensNameMap(): Map<string, string> {
  if (lensNameCache) {
    return lensNameCache;
  }
  const map = new Map<string, string>();
  for (const lens of getAllLenses("en")) {
    const brandLabel = lens.brand.charAt(0).toUpperCase() + lens.brand.slice(1);
    map.set(lens.id, lensDisplayName(brandLabel, lens.series, lens.model));
  }
  lensNameCache = map;
  return map;
}

export function formatLensSlug(slug: string): string {
  return lensNameMap().get(slug) ?? slug;
}

export function formatLensSlugList(joined: string): string {
  if (!joined) {
    return "";
  }
  return joined
    .split(",")
    .map((s) => formatLensSlug(s.trim()))
    .join(" · ");
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isFocalTarget(value: unknown): value is { value: number; reference: "equivalent" | "actual" } {
  if (!value || typeof value !== "object") {
    return false;
  }
  const target = value as Record<string, unknown>;
  return isPositiveFinite(target.value) && (target.reference === "equivalent" || target.reference === "actual");
}

export function formatFilterSnapshot(json: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return json;
  }
  if (!parsed || typeof parsed !== "object") {
    return json;
  }
  const f = parsed as Record<string, unknown>;
  const parts: string[] = [];

  const brands = f.brands;
  if (Array.isArray(brands) && brands.length > 0) {
    parts.push(`Brand: ${brands.join(",")}`);
  }
  if (typeof f.typeFilter === "string" && f.typeFilter) {
    parts.push(f.typeFilter === "prime" ? "Prime" : "Zoom");
  }
  if (typeof f.focusFilter === "string" && f.focusFilter) {
    parts.push(f.focusFilter === "auto" ? "AF" : "MF");
  }
  if (f.usage === "cine") {
    parts.push(`Usage: ${f.usage}`);
  }
  if (typeof f.focusMotorClass === "string" && f.focusMotorClass) {
    parts.push(`Motor: ${f.focusMotorClass}`);
  }
  const features = f.features;
  if (Array.isArray(features) && features.length > 0) {
    parts.push(`Features: ${features.join(",")}`);
  }
  if (typeof f.focalCategory === "string" && f.focalCategory) {
    parts.push(`Focal: ${f.focalCategory}`);
  }
  // Recorded before focal presets became single-select.
  const focal = f.focalCategories;
  if (Array.isArray(focal) && focal.length > 0) {
    parts.push(`Focal: ${focal.join(",")}`);
  }
  if (isFocalTarget(f.focalLength)) {
    parts.push(`Focal: ${f.focalLength.value}mm ${f.focalLength.reference}`);
  }
  if (isPositiveFinite(f.maxAperture)) {
    parts.push(`Max aperture: F${f.maxAperture} or faster`);
  }
  if (isPositiveFinite(f.weightLimit)) {
    parts.push(`Weight limit: ${f.weightLimit}g`);
  }
  if (isPositiveFinite(f.filterMm)) {
    parts.push(`Filter size: ${f.filterMm}mm`);
  }
  if (typeof f.opticalTrait === "string" && f.opticalTrait) {
    parts.push(`Trait: ${f.opticalTrait}`);
  }

  return parts.length > 0 ? parts.join(" · ") : "(no filters)";
}

/** The most-used filter combinations, merging rows that show the same filters in different recorded shapes. */
export function topFilterSnapshots(
  rows: Array<{ filters_json?: unknown; n?: unknown }>,
  limit: number,
): Array<{ display: string; filters_json: string; n: number }> {
  const merged = new Map<string, { display: string; filters_json: string; n: number; largest: number }>();
  for (const row of rows) {
    const json = String(row.filters_json ?? "");
    const n = typeof row.n === "number" ? row.n : Number(row.n) || 0;
    const display = formatFilterSnapshot(json);
    const entry = merged.get(display);
    if (!entry) {
      merged.set(display, { display, filters_json: json, n, largest: n });
    } else {
      entry.n += n;
      if (n > entry.largest) {
        entry.filters_json = json;
        entry.largest = n;
      }
    }
  }
  return [...merged.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map(({ display, filters_json, n }) => ({ display, filters_json, n }));
}

// Order is the tie-break.
const FILTER_DIMENSIONS: {
  label: string;
  isActive: (f: Record<string, unknown>) => boolean;
}[] = [
  { label: "Lens type (prime/zoom)", isActive: (f) => typeof f.typeFilter === "string" && !!f.typeFilter },
  { label: "Focus (AF/MF)", isActive: (f) => typeof f.focusFilter === "string" && !!f.focusFilter },
  { label: "Brand", isActive: (f) => Array.isArray(f.brands) && f.brands.length > 0 },
  // Recorded until late October 2026, when the lens library dropped its photo/cine switch.
  { label: "Usage (photo/cine)", isActive: (f) => f.usage === "cine" },
  {
    label: "Focal range",
    isActive: (f) =>
      (typeof f.focalCategory === "string" && !!f.focalCategory) ||
      (Array.isArray(f.focalCategories) && f.focalCategories.length > 0) ||
      isFocalTarget(f.focalLength),
  },
  { label: "Max aperture", isActive: (f) => isPositiveFinite(f.maxAperture) },
  { label: "Weight limit", isActive: (f) => isPositiveFinite(f.weightLimit) },
  { label: "Filter size", isActive: (f) => isPositiveFinite(f.filterMm) },
  { label: "Focus motor", isActive: (f) => typeof f.focusMotorClass === "string" && !!f.focusMotorClass },
  { label: "Features", isActive: (f) => Array.isArray(f.features) && f.features.length > 0 },
  { label: "Optical trait", isActive: (f) => typeof f.opticalTrait === "string" && !!f.opticalTrait },
];

// A type, not an interface: interfaces lack the implicit index signature Table's prop needs.
export type FilterDimensionUsage = {
  dimension: string;
  n: number;
};

export function aggregateFilterDimensions(
  rows: Array<{ filters?: unknown; n?: unknown }>,
): FilterDimensionUsage[] {
  const totals = new Map<string, number>(FILTER_DIMENSIONS.map((d) => [d.label, 0]));
  for (const row of rows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(row.filters ?? ""));
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object") {
      continue;
    }
    const f = parsed as Record<string, unknown>;
    const weight = typeof row.n === "number" ? row.n : Number(row.n) || 0;
    for (const dim of FILTER_DIMENSIONS) {
      if (dim.isActive(f)) {
        totals.set(dim.label, (totals.get(dim.label) ?? 0) + weight);
      }
    }
  }
  return FILTER_DIMENSIONS
    .map((d) => ({ dimension: d.label, n: totals.get(d.label) ?? 0 }))
    .sort((a, b) => b.n - a.n);
}

export function formatHref(href: string): string {
  return href
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
}

const SITE_HOST = new URL(SITE.url).hostname.toLowerCase();

const REFERRER_SOURCES: Array<{ label: string; domains?: string[]; pattern?: RegExp }> = [
  { label: "Bing", domains: ["bing.com"] },
  { label: "DuckDuckGo", domains: ["duckduckgo.com"] },
  { label: "Google", pattern: /^(?:[a-z0-9-]+\.)*google\.[a-z.]+$/ },
  { label: "ChatGPT", domains: ["chatgpt.com", "chat.openai.com"] },
  { label: "Perplexity", domains: ["perplexity.ai"] },
  { label: "Claude", domains: ["claude.ai"] },
  { label: "WeChat", domains: ["weixin110.qq.com", "mp.weixin.qq.com"] },
  { label: "GitHub", domains: ["github.com"] },
  { label: "Baidu", domains: ["baidu.com"] },
  { label: "Sogou", domains: ["sogou.com"] },
  { label: "Ecosia", domains: ["ecosia.org"] },
  { label: "Brave Search", domains: ["search.brave.com"] },
  { label: "Qwant", domains: ["qwant.com"] },
  { label: "Kagi", domains: ["kagi.com"] },
  { label: "Startpage", domains: ["startpage.com"] },
  { label: "Yahoo", domains: ["search.yahoo.com"] },
  { label: "Hacker News", domains: ["news.ycombinator.com"] },
  { label: "Reddit", domains: ["reddit.com"] },
  { label: "Xiaohongshu", domains: ["xiaohongshu.com", "xhslink.com"] },
  { label: "Zhihu", domains: ["zhihu.com"] },
  { label: "Bilibili", domains: ["bilibili.com"] },
];

function sourceLabel(host: string): string {
  for (const entry of REFERRER_SOURCES) {
    if (entry.pattern?.test(host)) {
      return entry.label;
    }
    if (entry.domains?.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      return entry.label;
    }
  }
  return host.replace(/^www\./, "");
}

/** Parse a `document.referrer` URL into a grouped source and host, dropping internal/local/OAuth hops. */
export function parseExternalReferrer(raw: string): { source: string; host: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    host === SITE_HOST ||
    host.endsWith(`.${SITE_HOST}`) ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".workers.dev") ||
    host === "accounts.google.com"
  ) {
    return null;
  }
  return { source: sourceLabel(host), host };
}

/** Group raw referrer counts into source -> host trees, returning total external count before limiting. */
export function aggregateExternalReferrers(
  rows: Array<{ referrer?: unknown; n?: unknown }>,
  limit = 20,
): { total: number; nodes: BreakdownNode[] } {
  const groups = new Map<string, { count: number; hosts: Map<string, number> }>();
  let total = 0;

  for (const row of rows) {
    const parsed = parseExternalReferrer(String(row.referrer ?? ""));
    if (!parsed) {
      continue;
    }
    const weight = typeof row.n === "number" ? row.n : Number(row.n);
    if (!Number.isFinite(weight) || weight <= 0) {
      continue;
    }
    total += weight;
    const entry = groups.get(parsed.source) ?? { count: 0, hosts: new Map<string, number>() };
    entry.count += weight;
    entry.hosts.set(parsed.host, (entry.hosts.get(parsed.host) ?? 0) + weight);
    groups.set(parsed.source, entry);
  }

  const nodes: BreakdownNode[] = [...groups.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([source, { count, hosts }]) => {
      const sortedHosts = [...hosts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([host, hostCount]) => ({ host, count: hostCount }));
      const children: BreakdownNode[] =
        sortedHosts.length > 1 || sortedHosts[0].host !== source
          ? sortedHosts.map(({ host, count: hostCount }) => ({
              value: host,
              label: host,
              count: hostCount,
              children: [],
            }))
          : [];
      return { value: source, label: source, count, children };
    });

  return { total, nodes };
}
