/** Where the prompts keep what they have shown: localStorage, or sessionStorage for the current visit. */
export interface PromptStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

const DAY_MS = 86_400_000;

const REVISIT_DISTINCT_DAYS = 2;
const REVISIT_WINDOW_DAYS = 30;
const DEEP_BROWSE_LENS_COUNT = 3;
export const COMPARE_STAY_MS = 15_000;

// Shared by the prompts that appear on their own, so they never pile up on one visitor.
const GLOBAL_SHOWN_COOLDOWN_MS = DAY_MS;
const DISMISS_COOLDOWN_MS = 14 * DAY_MS;
const OPENED_COOLDOWN_MS = 60 * DAY_MS;

const VISIT_DAYS_KEY = "atlens_visit_days";
const VIEWED_LENSES_KEY = "atlens_support_viewed_lenses";
const LAST_SHOWN_AT_KEY = "atlens_support_last_shown_at";
const LAST_DISMISSED_AT_KEY = "atlens_support_last_dismissed_at";
const LAST_OPENED_AT_KEY = "atlens_support_last_opened_at";
// When the floating card was last finished, in epoch ms.
const REVISIT_DONE_KEY = "atlens_support_revisit_done";
// Browsers that finished the card before it kept the time hold this; they are never prompted again.
const LEGACY_DONE = "1";
// Set once a supporter leaves their name; keeps all support prompts permanently silent in this browser.
const SUPPORT_CLAIMED_KEY = "atlens_support_claimed";
const CLAIMED_VALUE = "1";

/** Prompts that show at most once per interval, and how many days that interval is. */
const CLAIMED_PROMPTS = {
  poster: { key: "atlens_support_poster_at", days: 7 },
  iris_helpful: { key: "atlens_support_iris_helpful_at", days: 7 },
  iris_turns: { key: "atlens_support_iris_turns_at", days: 14 },
} as const;

export type ClaimedPrompt = keyof typeof CLAIMED_PROMPTS;

export type PromptAction = "dismissed" | "opened";

export function browserPromptStore(): PromptStore {
  return {
    get: (key) => window.localStorage.getItem(key),
    set: (key, value) => window.localStorage.setItem(key, value),
  };
}

export function sessionStoragePromptStore(): PromptStore {
  return {
    get: (key) => window.sessionStorage.getItem(key),
    set: (key, value) => window.sessionStorage.setItem(key, value),
  };
}

// Private windows and blocked site data throw on access; a prompt then simply never shows.
function read(store: PromptStore, key: string): string | null | undefined {
  try {
    return store.get(key);
  } catch {
    return undefined;
  }
}

function write(store: PromptStore, key: string, value: string): boolean {
  try {
    store.set(key, value);
    return true;
  } catch {
    return false;
  }
}

function readList(store: PromptStore, key: string): unknown[] {
  const raw = read(store, key);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** The visitor's local calendar day, as epoch ms of its midnight. */
function localDay(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function visitDays(store: PromptStore, now: number): number[] {
  const since = localDay(now) - (REVISIT_WINDOW_DAYS - 1) * DAY_MS;
  return readList(store, VISIT_DAYS_KEY).filter((day): day is number => typeof day === "number" && day >= since);
}

export function recordVisit(store: PromptStore, now = Date.now()): void {
  const days = visitDays(store, now);
  const today = localDay(now);
  if (!days.includes(today)) {
    write(store, VISIT_DAYS_KEY, JSON.stringify([...days, today]));
  }
}

export function revisitPromptDue(store: PromptStore, now = Date.now()): boolean {
  return visitDays(store, now).length >= REVISIT_DISTINCT_DAYS;
}

/** The lens a locale-free or locale-prefixed path is the detail page of. */
export function lensDetailIdFromPath(pathname: string): string | null {
  const segment = /^(?:\/(?:zh|en))?\/lenses\/(?:x|gfx)\/([^/?#]+)$/.exec(pathname)?.[1];
  return segment && !["brands", "browse", "charts", "collections", "compare"].includes(segment) ? segment : null;
}

export function isComparePath(pathname: string): boolean {
  return /^(?:\/(?:zh|en))?\/lenses\/(?:x|gfx)\/compare(?:\/|$)/.test(pathname);
}

function viewedLenses(store: PromptStore): string[] {
  return readList(store, VIEWED_LENSES_KEY).filter((id): id is string => typeof id === "string");
}

/** Notes a lens page viewed this visit and returns how many different lenses that makes. */
export function recordLensView(sessionStore: PromptStore, lensId: string): number {
  const viewed = viewedLenses(sessionStore);
  if (viewed.includes(lensId)) {
    return viewed.length;
  }
  const next = [...viewed, lensId];
  return write(sessionStore, VIEWED_LENSES_KEY, JSON.stringify(next)) ? next.length : viewed.length;
}

export function deepBrowseDue(sessionStore: PromptStore): boolean {
  return viewedLenses(sessionStore).length >= DEEP_BROWSE_LENS_COUNT;
}

/** Permanently silences support prompts in this browser after a supporter submits their name. */
export function markSupportClaimed(store: PromptStore): void {
  write(store, SUPPORT_CLAIMED_KEY, CLAIMED_VALUE);
}

export function isSupportClaimed(store: PromptStore): boolean {
  return read(store, SUPPORT_CLAIMED_KEY) === CLAIMED_VALUE;
}

/** Whether any prompt may appear on its own now. */
export function canShowProactivePrompt(store: PromptStore, now = Date.now()): boolean {
  if (isSupportClaimed(store)) {
    return false;
  }
  const silences = [
    [LAST_SHOWN_AT_KEY, GLOBAL_SHOWN_COOLDOWN_MS],
    [LAST_DISMISSED_AT_KEY, DISMISS_COOLDOWN_MS],
    [LAST_OPENED_AT_KEY, OPENED_COOLDOWN_MS],
    [REVISIT_DONE_KEY, DISMISS_COOLDOWN_MS],
  ] as const;
  return (
    read(store, REVISIT_DONE_KEY) !== LEGACY_DONE &&
    silences.every(([key, cooldown]) => {
      const at = read(store, key);
      return at === null || (at !== undefined && now - Number(at) >= cooldown);
    })
  );
}

export function recordProactiveShown(store: PromptStore, now = Date.now()): void {
  write(store, LAST_SHOWN_AT_KEY, String(now));
}

/** The visitor closed a support prompt or followed it; every prompt then stays quiet for a while. */
export function recordSupportAction(store: PromptStore, action: PromptAction, now = Date.now()): void {
  write(store, action === "opened" ? LAST_OPENED_AT_KEY : LAST_DISMISSED_AT_KEY, String(now));
}

/** `recordSupportAction` for the floating card, whose response an account also remembers. */
export function finishFloatingPrompt(store: PromptStore, action: PromptAction, now = Date.now()): void {
  write(store, REVISIT_DONE_KEY, String(now));
  recordSupportAction(store, action, now);
}

/** Whether this browser holds a response to the floating card that an account should learn of. */
export function revisitPromptDone(store: PromptStore, now = Date.now()): boolean {
  if (isSupportClaimed(store)) {
    return true;
  }
  const done = read(store, REVISIT_DONE_KEY);
  return done === LEGACY_DONE || (typeof done === "string" && now - Number(done) < DISMISS_COOLDOWN_MS);
}

/** Copies the account's response into this browser, unless the browser holds a later one. */
export function adoptAccountResponse(store: PromptStore, respondedAt: number): void {
  const done = read(store, REVISIT_DONE_KEY);
  if (done === null || Number(done) < respondedAt) {
    write(store, REVISIT_DONE_KEY, String(respondedAt));
  }
}

// The account keeps only the time, not whether the card was closed or followed, so both get the longer wait.
export function accountSilencesPrompt(respondedAt: number | null, now = Date.now()): boolean {
  return respondedAt !== null && now - respondedAt < OPENED_COOLDOWN_MS;
}

/** Whether `prompt` may show now; claiming it starts its interval. */
export function claimPrompt(store: PromptStore, prompt: ClaimedPrompt, now = Date.now()): boolean {
  if (isSupportClaimed(store)) {
    return false;
  }
  // The line after Helpful answers a tap, so it is not one of the prompts that appear on their own.
  const proactive = prompt !== "iris_helpful";
  if (proactive && !canShowProactivePrompt(store, now)) {
    return false;
  }
  const { key, days } = CLAIMED_PROMPTS[prompt];
  const last = read(store, key);
  if (last === undefined || (last !== null && now - Number(last) < days * DAY_MS) || !write(store, key, String(now))) {
    return false;
  }
  if (proactive) {
    recordProactiveShown(store, now);
  }
  return true;
}
