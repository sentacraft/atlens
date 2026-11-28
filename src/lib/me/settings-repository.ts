import "server-only";

import {
  DEFAULT_USER_SETTINGS,
  type UserSettings,
  type UserSettingsPatch,
} from "@/lib/me/settings-schema";

interface SettingsRow {
  default_mount: UserSettings["defaultMount"];
  locale: UserSettings["locale"];
  support_prompt_responded_at: number | null;
}

function toSettings(row: SettingsRow | null): UserSettings {
  return row
    ? { defaultMount: row.default_mount, locale: row.locale, supportPromptRespondedAt: row.support_prompt_responded_at }
    : { ...DEFAULT_USER_SETTINGS };
}

export async function getUserSettings(db: D1Database, userId: string): Promise<UserSettings> {
  const row = await db
    .prepare("SELECT default_mount, locale, support_prompt_responded_at FROM user_settings WHERE user_id = ?")
    .bind(userId)
    .first<SettingsRow>();
  return toSettings(row);
}

export async function updateUserSettings(
  db: D1Database,
  input: { userId: string; patch: UserSettingsPatch; now?: number },
): Promise<UserSettings> {
  const now = input.now ?? Date.now();
  const { defaultMount, locale, supportPromptResponded } = input.patch;
  const updates = ["updated_at = excluded.updated_at"];
  if (defaultMount !== undefined) {
    updates.push("default_mount = excluded.default_mount");
  }
  if (locale !== undefined) {
    updates.push("locale = excluded.locale");
  }
  if (supportPromptResponded) {
    updates.push("support_prompt_responded_at = excluded.support_prompt_responded_at");
  }

  const row = await db
    .prepare(
      `INSERT INTO user_settings (user_id, default_mount, locale, support_prompt_responded_at, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET ${updates.join(", ")}
      RETURNING default_mount, locale, support_prompt_responded_at`,
    )
    .bind(
      input.userId,
      defaultMount ?? DEFAULT_USER_SETTINGS.defaultMount,
      locale === undefined ? DEFAULT_USER_SETTINGS.locale : locale,
      supportPromptResponded ? now : DEFAULT_USER_SETTINGS.supportPromptRespondedAt,
      now,
    )
    .first<SettingsRow>();
  return toSettings(row);
}

/** The language an account saved, looked up by email for mail sent before sign-in. */
export async function getSavedLocaleByEmail(
  db: D1Database,
  email: string,
): Promise<UserSettings["locale"]> {
  const row = await db
    .prepare(
      "SELECT s.locale FROM user u JOIN user_settings s ON s.user_id = u.id WHERE u.email = ? COLLATE NOCASE",
    )
    .bind(email)
    .first<{ locale: UserSettings["locale"] }>();
  return row?.locale ?? null;
}
