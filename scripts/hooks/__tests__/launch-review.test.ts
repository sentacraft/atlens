import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const hook = path.resolve(import.meta.dirname, "../launch-review.mjs");
const page = "src/app/[locale]/new-page/page.tsx";
const route = "src/app/api/new-route/route.ts";
let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(realpathSync(tmpdir()), "launch-review-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  for (const file of [page, route]) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), "");
  }
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function runHook(name: string, args: Record<string, unknown>, error?: string) {
  const result = spawnSync(process.execPath, [hook], {
    cwd: root,
    input: JSON.stringify({ workspacePaths: [root], toolCall: { name, args }, error }),
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  return result;
}

describe("launch-review Antigravity events", () => {
  it("reports a newly written page or API route", () => {
    const writtenPage = runHook("write_to_file", { TargetFile: path.join(root, page), Overwrite: false });
    expect(writtenPage.stderr).toContain(`- ${page}`);
    expect(writtenPage.stdout).toBe("{}");

    const writtenRoute = runHook("write_file", { Path: route });
    expect(writtenRoute.stderr).toContain(`- ${route}`);
  });

  it("ignores edits, overwrites, failed writes and tracked files", () => {
    expect(runHook("replace_file_content", { TargetFile: page }).stderr).toBe("");
    expect(runHook("write_to_file", { TargetFile: page, Overwrite: true }).stderr).toBe("");
    expect(runHook("write_file", { Path: page }, "write failed").stderr).toBe("");

    execFileSync("git", ["--literal-pathspecs", "add", "--", page], { cwd: root });
    expect(runHook("write_file", { Path: page }).stderr).toBe("");
  });
});
