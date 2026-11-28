import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createSqliteD1 } from "../../__tests__/support/sqlite-d1";
import {
  addUserFavorite,
  FavoritesLimitError,
  listUserFavorites,
  MAX_FAVORITES,
  mergeUserFavorites,
  removeUserFavorite,
} from "../favorites-repository";
import {
  addUserGear,
  deleteUserGear,
  GearLimitError,
  listUserGear,
  MAX_GEAR_ITEMS,
  type NewGearItem,
} from "../gear-repository";
import { getUserSettings, updateUserSettings } from "../settings-repository";

let db: D1Database;
let sqlite: DatabaseSync;

beforeEach(() => {
  ({ d1: db, sqlite } = createSqliteD1("migrations/app"));
  for (const id of ["owner", "stranger"]) {
    sqlite
      .prepare("INSERT INTO user (id, name, email, createdAt, updatedAt) VALUES (?, ?, ?, 0, 0)")
      .run(id, id, `${id}@example.test`);
  }
});

const body: NewGearItem = { kind: "body", catalogId: "fujifilm-x-t5", name: "X-T5", brand: "fujifilm", mount: "X" };
const manualLens: NewGearItem = {
  kind: "lens",
  name: "Super Takumar 50mm F1.4",
  brand: "Pentax",
  mount: "X",
  manual: {
    brand: "Pentax",
    model: "Super Takumar 50mm F1.4",
    mount: "X",
    focalMinMm: 50,
    focalMaxMm: 50,
    maxApertureWide: 1.4,
    autofocus: false,
    adapted: true,
    originalMount: "M42",
    opticalTraits: [],
    weightG: 230,
    notes: "Yellowed glass",
  },
};

describe("user gear", () => {
  it("stores a manual lens and reads every field back", async () => {
    const added = await addUserGear(db, { userId: "owner", item: manualLens, id: "g1", now: 5 });

    expect(added).toEqual({
      id: "g1",
      kind: "lens",
      name: "Super Takumar 50mm F1.4",
      brand: "Pentax",
      mount: "X",
      manual: manualLens.manual,
      createdAt: 5,
    });
    await expect(listUserGear(db, "owner")).resolves.toEqual([added]);
  });

  it("returns the existing row when a catalog item is added twice", async () => {
    const first = await addUserGear(db, { userId: "owner", item: body, id: "g1", now: 1 });
    const second = await addUserGear(db, { userId: "owner", item: body, id: "g2", now: 2 });

    expect(second).toEqual(first);
    expect(second).not.toHaveProperty("manual");
    await expect(listUserGear(db, "owner")).resolves.toHaveLength(1);
  });

  it("keeps each user's gear separate", async () => {
    await addUserGear(db, { userId: "owner", item: body });

    await expect(listUserGear(db, "stranger")).resolves.toEqual([]);
  });

  it("deletes only the owner's item", async () => {
    await addUserGear(db, { userId: "owner", item: body, id: "g1" });

    await expect(deleteUserGear(db, { userId: "stranger", gearId: "g1" })).resolves.toBe(false);
    await expect(deleteUserGear(db, { userId: "owner", gearId: "g1" })).resolves.toBe(true);
    await expect(listUserGear(db, "owner")).resolves.toEqual([]);
  });

  it("gives only one of two concurrent manual entries the last gear slot", async () => {
    for (let i = 0; i < MAX_GEAR_ITEMS - 1; i++) {
      await addUserGear(db, { userId: "owner", item: manualLens, id: `g${i}` });
    }

    const results = await Promise.allSettled(["last-1", "last-2"].map((id) =>
      addUserGear(db, { userId: "owner", item: manualLens, id }),
    ));

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toEqual([
      { status: "rejected", reason: expect.any(GearLimitError) },
    ]);
    await expect(listUserGear(db, "owner")).resolves.toHaveLength(MAX_GEAR_ITEMS);
    await expect(addUserGear(db, { userId: "owner", item: manualLens })).rejects.toBeInstanceOf(GearLimitError);
  });

  it("returns the same catalog row when concurrent adds fill the last gear slot", async () => {
    for (let i = 0; i < MAX_GEAR_ITEMS - 1; i++) {
      await addUserGear(db, { userId: "owner", item: manualLens, id: `g${i}` });
    }

    const [first, second] = await Promise.all([
      addUserGear(db, { userId: "owner", item: body, id: "first", now: 1 }),
      addUserGear(db, { userId: "owner", item: body, id: "second", now: 2 }),
    ]);

    expect(second).toEqual(first);
    await expect(addUserGear(db, { userId: "owner", item: body })).resolves.toEqual(first);
    await expect(listUserGear(db, "owner")).resolves.toHaveLength(MAX_GEAR_ITEMS);
  });

  it.each([
    ["a body without a catalog id", "'body', NULL, '{}'"],
    ["a row with both a catalog id and a manual entry", "'lens', 'fujifilm-x-t5', '{}'"],
    ["a row with neither", "'lens', NULL, NULL"],
  ])("refuses %s at the database level", (_, values) => {
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO user_gear (id, user_id, kind, catalog_id, manual_json, name, brand, mount, created_at) VALUES ('x', 'owner', ${values}, 'X', 'fujifilm', 'X', 0)`,
        )
        .run(),
    ).toThrow(/CHECK/);
  });

  it("is deleted with the account", async () => {
    await addUserGear(db, { userId: "owner", item: body });
    await addUserFavorite(db, { userId: "owner", lensId: "fujifilm-xf-56mmf12-r-wr-x" });
    await updateUserSettings(db, { userId: "owner", patch: { defaultMount: "G" } });

    sqlite.prepare("DELETE FROM user WHERE id = 'owner'").run();

    for (const table of ["user_gear", "user_favorites", "user_settings"]) {
      expect(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
  });
});

describe("user favorites", () => {
  it("lists newest first and ignores duplicates", async () => {
    await addUserFavorite(db, { userId: "owner", lensId: "a", now: 1 });
    await addUserFavorite(db, { userId: "owner", lensId: "b", now: 2 });
    await addUserFavorite(db, { userId: "owner", lensId: "a", now: 3 });

    await expect(listUserFavorites(db, "owner")).resolves.toEqual([
      { lensId: "b", createdAt: 2 },
      { lensId: "a", createdAt: 1 },
    ]);
  });

  it("removes a favorite, and removing a missing one is a no-op", async () => {
    await addUserFavorite(db, { userId: "owner", lensId: "a" });

    await removeUserFavorite(db, { userId: "owner", lensId: "a" });
    await removeUserFavorite(db, { userId: "owner", lensId: "a" });

    await expect(listUserFavorites(db, "owner")).resolves.toEqual([]);
  });

  it("gives only one of two concurrent adds the last favorites slot but still accepts a duplicate", async () => {
    for (let i = 0; i < MAX_FAVORITES - 1; i++) {
      await addUserFavorite(db, { userId: "owner", lensId: `lens-${i}` });
    }

    const results = await Promise.allSettled(["last-1", "last-2"].map((lensId) =>
      addUserFavorite(db, { userId: "owner", lensId }),
    ));

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toEqual([
      { status: "rejected", reason: expect.any(FavoritesLimitError) },
    ]);
    await expect(listUserFavorites(db, "owner")).resolves.toHaveLength(MAX_FAVORITES);
    await expect(addUserFavorite(db, { userId: "owner", lensId: "lens-0" })).resolves.toBeUndefined();
    await expect(addUserFavorite(db, { userId: "owner", lensId: "new" })).rejects.toBeInstanceOf(
      FavoritesLimitError,
    );
  });

  it("merges unique guest favorites in newest-first order and caps at MAX_FAVORITES", async () => {
    await addUserFavorite(db, { userId: "owner", lensId: "existing", now: 10 });

    await expect(
      mergeUserFavorites(db, { userId: "owner", lensIds: ["new-1", "existing", "new-2", "new-1"], now: 100 }),
    ).resolves.toEqual({ added: 2, skippedLimit: 0 });

    await expect(listUserFavorites(db, "owner")).resolves.toEqual([
      { lensId: "new-1", createdAt: 100 },
      { lensId: "new-2", createdAt: 99 },
      { lensId: "existing", createdAt: 10 },
    ]);

    const filler = Array.from({ length: MAX_FAVORITES - 3 }, (_, index) => `fill-${index}`);
    await expect(mergeUserFavorites(db, { userId: "owner", lensIds: filler, now: 500 })).resolves.toEqual({
      added: MAX_FAVORITES - 3,
      skippedLimit: 0,
    });
    await expect(mergeUserFavorites(db, { userId: "owner", lensIds: ["overflow-1", "new-1", "overflow-2"] })).resolves.toEqual({
      added: 0,
      skippedLimit: 2,
    });
  });

  it("batches a merge and counts only favorites blocked by the limit after a concurrent add", async () => {
    const filler = Array.from({ length: MAX_FAVORITES - 2 }, (_, index) => `fill-${index}`);
    await mergeUserFavorites(db, { userId: "owner", lensIds: filler, now: 500 });
    const batch = vi.spyOn(db, "batch");

    const merge = mergeUserFavorites(db, { userId: "owner", lensIds: ["shared", "accepted", "overflow"], now: 1000 });
    sqlite.prepare("INSERT INTO user_favorites (user_id, lens_id, created_at) VALUES (?, ?, ?)")
      .run("owner", "shared", 900);

    await expect(merge).resolves.toEqual({ added: 1, skippedLimit: 1 });
    expect(batch).toHaveBeenCalledOnce();
    const favorites = await listUserFavorites(db, "owner");
    expect(favorites).toHaveLength(MAX_FAVORITES);
    expect(favorites.slice(0, 2)).toEqual([
      { lensId: "accepted", createdAt: 999 },
      { lensId: "shared", createdAt: 900 },
    ]);
  });
});

describe("user settings", () => {
  it("returns the defaults before anything is saved", async () => {
    await expect(getUserSettings(db, "owner")).resolves.toEqual({ defaultMount: "X", locale: null, supportPromptRespondedAt: null });
  });

  it("merges each patch into the saved settings", async () => {
    await updateUserSettings(db, { userId: "owner", patch: { locale: "zh" } });
    const settings = await updateUserSettings(db, { userId: "owner", patch: { defaultMount: "G" } });

    expect(settings).toEqual({ defaultMount: "G", locale: "zh", supportPromptRespondedAt: null });
    await expect(getUserSettings(db, "owner")).resolves.toEqual(settings);
  });

  it("preserves fields written by concurrent patches, including an explicit null locale", async () => {
    await updateUserSettings(db, { userId: "owner", patch: { locale: "zh" } });

    const [, , last] = await Promise.all([
      updateUserSettings(db, { userId: "owner", patch: { defaultMount: "G" } }),
      updateUserSettings(db, { userId: "owner", patch: { locale: null } }),
      updateUserSettings(db, { userId: "owner", patch: { supportPromptResponded: true }, now: 1234 }),
    ]);

    expect(last).toEqual({ defaultMount: "G", locale: null, supportPromptRespondedAt: 1234 });
    await expect(getUserSettings(db, "owner")).resolves.toEqual(last);
  });

  it("stamps when the returning-visit prompt was finished, and keeps it through other patches", async () => {
    await updateUserSettings(db, { userId: "owner", patch: { supportPromptResponded: true }, now: 1234 });
    await updateUserSettings(db, { userId: "owner", patch: { locale: "en" }, now: 5678 });

    await expect(getUserSettings(db, "owner")).resolves.toMatchObject({ supportPromptRespondedAt: 1234, locale: "en" });
  });

  it("can clear the language back to unset", async () => {
    await updateUserSettings(db, { userId: "owner", patch: { locale: "en" } });
    await updateUserSettings(db, { userId: "owner", patch: { locale: null } });

    await expect(getUserSettings(db, "owner")).resolves.toEqual({ defaultMount: "X", locale: null, supportPromptRespondedAt: null });
  });

  it("rejects an unknown mount at the database level", () => {
    expect(() =>
      sqlite.prepare("INSERT INTO user_settings (user_id, default_mount, updated_at) VALUES ('owner', 'Z', 0)").run(),
    ).toThrow(/CHECK/);
  });
});
