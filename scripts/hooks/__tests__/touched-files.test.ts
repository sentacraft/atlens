import path from "node:path";
import { describe, expect, it } from "vitest";
import { touchedFiles } from "../touched-files.mjs";

const root = path.resolve("project");
const command = [
  "*** Begin Patch",
  "*** Update File: button.tsx",
  "*** Add File: new page.tsx",
  "*** Delete File: old.tsx",
  "*** End Patch",
].join("\n");

describe("touchedFiles", () => {
  it("reads Codex apply_patch commands relative to the event cwd", () => {
    const event = {
      cwd: path.join(root, "src"),
      tool_name: "apply_patch",
      tool_input: { command },
    };

    expect(touchedFiles(event, root)).toEqual(["src/button.tsx", "src/new page.tsx", "src/old.tsx"]);
  });

  it("uses the repository root when the event has no cwd", () => {
    expect(touchedFiles({ tool_name: "apply_patch", tool_input: { command } }, root))
      .toEqual(["button.tsx", "new page.tsx", "old.tsx"]);
  });

  it("ignores patch-shaped command text from other tools", () => {
    expect(touchedFiles({ tool_name: "exec_command", tool_input: { command } }, root)).toEqual([]);
  });
});
