import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";

// eval/promptfoo/provider.mjs imports this file under Node's type stripping, which cannot
// resolve "@/" paths: import packages only.

/** Tools whose `intro` is the reply's opening, shown above what the tool presents. */
export const LEAD_TOOLS: ReadonlySet<string> = new Set(["recommendLenses", "showLensImages", "listLenses", "askChoices"]);

const INTRO_DESCRIPTION =
  "1–2 concise opening sentences shown above the cards, table, images, or questions, in the user's language: " +
  "frame the user's need, relevant saved gear, and selection criteria. Link named lenses as [Lens Name](lens:ref); leave camera bodies unlinked.";

/** The `intro` input of a lead tool. It goes first in the schema so it streams first. */
export function introField(required: true): z.ZodString;
export function introField(required: false): z.ZodOptional<z.ZodString>;
export function introField(required: boolean) {
  return required
    ? z.string().min(1).describe(INTRO_DESCRIPTION)
    : z.string().optional().describe(INTRO_DESCRIPTION);
}

function fieldsOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/**
 * The lead a tool part shows, or undefined for other parts and failed calls (the retry sends its
 * own). Untrimmed while the input is still streaming.
 */
export function leadOf(part: unknown): string | undefined {
  // Read loosely: input is partial while streaming, and stored turns may predate the schemas.
  const fields = fieldsOf(part);
  if (typeof fields.type !== "string" || !isToolUIPart(part as UIMessage["parts"][number])) {
    return undefined;
  }
  const name = getToolName(part as Parameters<typeof getToolName>[0]);
  if (!LEAD_TOOLS.has(name) || fields.state === "output-error") {
    return undefined;
  }
  const input = fieldsOf(fields.input);
  const output = fieldsOf(fields.output);
  // Compatibility: stored tables hold the text as `caption`, and some stored cards only as
  // `output.intro`. Saved conversations have no retention limit, so both stay until migrated.
  const candidates = [input.intro, output.intro, ...(name === "listLenses" ? [input.caption, output.caption] : [])];
  const lead = candidates.find((value): value is string => typeof value === "string" && value.trim().length > 0);
  return fields.state === "input-streaming" ? lead : lead?.trim();
}

/** A tool result's model-facing text, quoting the intro the user has already read. */
export function leadModelNote(intro: string | undefined, shownNoun: string, extraInstruction: string): string {
  return intro ? `Intro shown above ${shownNoun}: "${intro}"\n${extraInstruction}` : extraInstruction;
}

// An unclosed "[label" or "[label](destination" at the very end, or a citation marker "[^]" that
// has no destination yet.
const INCOMPLETE_TRAILING_LINK_RE = /!?\[(?:\^\]|[^[\]\n]*(?:\]\([^()\n]*)?)$/;

function endsInsideCode(text: string): boolean {
  const fences = text.match(/^ {0,3}(?:```|~~~)/gm)?.length ?? 0;
  const lastLine = text.slice(text.lastIndexOf("\n") + 1);
  return fences % 2 === 1 || (lastLine.match(/`/g)?.length ?? 0) % 2 === 1;
}

/** Partial markdown without a half-typed trailing link, so its raw syntax never flashes. */
export function streamingSafeMarkdown(text: string): string {
  const match = INCOMPLETE_TRAILING_LINK_RE.exec(text);
  if (!match || endsInsideCode(text.slice(0, match.index))) {
    return text;
  }
  return text.slice(0, match.index).trimEnd();
}

/** The picks of a partial `recommendLenses` input whose ref has fully arrived. */
export function completedPicks(partialInput: unknown): { ref: string; reason: string }[] {
  const { picks } = fieldsOf(partialInput);
  if (!Array.isArray(picks)) {
    return [];
  }
  const completed = new Map<string, string>();
  picks.forEach((pick: unknown, index) => {
    const entry = fieldsOf(pick);
    const { ref, reason } = entry;
    const keys = Object.keys(entry);
    // The partial parser closes an unfinished string, so a ref is whole only once the stream has
    // moved past it: to a later key, or to the next pick.
    const closed = index < picks.length - 1 || keys.indexOf("reason") > keys.indexOf("ref");
    if (closed && typeof ref === "string" && ref && !completed.has(ref)) {
      completed.set(ref, typeof reason === "string" ? reason : "");
    }
  });
  return [...completed].map(([ref, reason]) => ({ ref, reason }));
}
