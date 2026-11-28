import "server-only";
import { MAX_FAVORITES, type MergeFavoritesResult } from "@/lib/me/favorites-schema";

export { MAX_FAVORITES };

export class FavoritesLimitError extends Error {
  constructor() {
    super("favorites_limit_reached");
    this.name = "FavoritesLimitError";
  }
}

export interface FavoriteLens {
  lensId: string;
  createdAt: number;
}

const INSERT_FAVORITE = `INSERT INTO user_favorites (user_id, lens_id, created_at)
  SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM user_favorites WHERE user_id = ?) < ?
  ON CONFLICT (user_id, lens_id) DO NOTHING`;

export async function listUserFavorites(db: D1Database, userId: string): Promise<FavoriteLens[]> {
  const { results } = await db
    .prepare("SELECT lens_id, created_at FROM user_favorites WHERE user_id = ? ORDER BY created_at DESC, lens_id")
    .bind(userId)
    .all<{ lens_id: string; created_at: number }>();
  return results.map((row) => ({ lensId: row.lens_id, createdAt: row.created_at }));
}

/** Idempotent: favoriting a lens twice keeps the first timestamp. */
export async function addUserFavorite(
  db: D1Database,
  input: { userId: string; lensId: string; now?: number },
): Promise<void> {
  const { userId, lensId } = input;
  const { meta } = await db
    .prepare(INSERT_FAVORITE)
    .bind(userId, lensId, input.now ?? Date.now(), userId, MAX_FAVORITES)
    .run();
  if (meta.changes > 0) {
    return;
  }
  const existing = await db
    .prepare("SELECT 1 AS found FROM user_favorites WHERE user_id = ? AND lens_id = ?")
    .bind(userId, lensId)
    .first();
  if (!existing) {
    throw new FavoritesLimitError();
  }
}

/** Idempotent: removing a lens that is not a favorite is not an error. */
export async function removeUserFavorite(
  db: D1Database,
  input: { userId: string; lensId: string },
): Promise<void> {
  await db
    .prepare("DELETE FROM user_favorites WHERE user_id = ? AND lens_id = ?")
    .bind(input.userId, input.lensId)
    .run();
}

/** Merges newest-first guest favorites into the account without exceeding MAX_FAVORITES. */
export async function mergeUserFavorites(
  db: D1Database,
  input: { userId: string; lensIds: string[]; now?: number },
): Promise<MergeFavoritesResult> {
  const { userId, lensIds } = input;
  const uniqueIds = Array.from(new Set(lensIds));
  if (uniqueIds.length === 0) {
    return { added: 0, skippedLimit: 0 };
  }
  const selectExisting = db
    .prepare("SELECT lens_id FROM user_favorites WHERE user_id = ?")
    .bind(userId);
  const { results } = await selectExisting.all<{ lens_id: string }>();
  const existing = new Set(results.map((row) => row.lens_id));
  const toAdd = uniqueIds.filter((id) => !existing.has(id));
  if (toAdd.length === 0) {
    return { added: 0, skippedLimit: 0 };
  }

  const baseNow = input.now ?? Date.now();
  const insert = db.prepare(INSERT_FAVORITE);
  // Read inside the batch too: an intervening duplicate also yields zero changes.
  const [beforeInsert, ...inserts] = await db.batch<{ lens_id: string }>([
    selectExisting,
    ...toAdd.map((id, index) => insert.bind(userId, id, baseNow - index, userId, MAX_FAVORITES)),
  ]);
  const alreadyPresent = new Set(beforeInsert.results.map((row) => row.lens_id));
  const totalToAdd = toAdd.filter((id) => !alreadyPresent.has(id)).length;
  const added = inserts.reduce((total, result) => total + result.meta.changes, 0);
  return { added, skippedLimit: totalToAdd - added };
}
