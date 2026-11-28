import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { ASK_CHOICES } from "@/lib/ai/choice-request";
import { ASK_FOR_GEAR } from "@/lib/ai/gear-request";

export function isAwaitingUserToolPart(part: UIMessage["parts"][number]): boolean {
  return isToolUIPart(part) && (
    (part.state === "approval-requested" && !part.approval.isAutomatic) ||
    (part.state === "input-available" && [ASK_FOR_GEAR, ASK_CHOICES].includes(getToolName(part)))
  );
}
