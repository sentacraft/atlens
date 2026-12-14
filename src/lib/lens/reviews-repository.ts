import "server-only";
import type { LensReviewClaim, LensReviewSource } from "./reviews";

export interface LensReviews {
  sources: LensReviewSource[];
  claims: LensReviewClaim[];
}

/** Review claims for the given lenses, keyed by lens id; a lens without a row is absent. */
export async function loadLensReviews(db: D1Database, lensIds: string[]): Promise<Map<string, LensReviews>> {
  if (lensIds.length === 0) {
    return new Map();
  }
  const { results } = await db
    .prepare(`SELECT lens_id, sources, claims FROM lens_reviews WHERE lens_id IN (${lensIds.map(() => "?").join(", ")})`)
    .bind(...lensIds)
    .all<{ lens_id: string; sources: string; claims: string }>();
  return new Map(
    results.map((row) => [row.lens_id, { sources: JSON.parse(row.sources), claims: JSON.parse(row.claims) }]),
  );
}

// D1 caps bound parameters at 100 per statement; batched queries can exceed that across matches + maybe.
const REVIEW_COUNT_CHUNK = 80;

/** Independent review counts by lens id; lenses with no reviews are absent. */
export async function loadLensReviewCounts(db: D1Database, lensIds: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(lensIds)];
  if (unique.length === 0) {
    return new Map();
  }
  const counts = new Map<string, number>();
  for (let i = 0; i < unique.length; i += REVIEW_COUNT_CHUNK) {
    const chunk = unique.slice(i, i + REVIEW_COUNT_CHUNK);
    const { results } = await db
      .prepare(`SELECT lens_id, source_count FROM lens_reviews WHERE lens_id IN (${chunk.map(() => "?").join(", ")})`)
      .bind(...chunk)
      .all<{ lens_id: string; source_count: number }>();
    for (const row of results) {
      if (row.source_count > 0) {
        counts.set(row.lens_id, row.source_count);
      }
    }
  }
  return counts;
}
