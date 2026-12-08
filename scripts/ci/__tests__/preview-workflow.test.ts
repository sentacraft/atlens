import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { statusContext } from "../preview-target.mts";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const receiver = read(".github/workflows/preview-smoke.yml");
const filter = `github.event.context == '${statusContext}' && github.event.state == 'success'`;

function job(name: string): string {
  const start = receiver.indexOf(`\n  ${name}:\n`);
  const next = receiver.slice(start + 1).search(/\n {2}[a-z]+:\n/);
  return receiver.slice(start, next === -1 ? undefined : start + 1 + next);
}

/** The shell of every block-style `run:` step, dedented. */
function scripts(yaml: string): string[] {
  return [...yaml.matchAll(/^( +)run: \|\n((?:\1 {2}.*\n|\n)+)/gm)]
    .map(([, indent, body]) => body.replace(new RegExp(`^${indent} {2}`, "gm"), ""));
}

const temporary: string[] = [];
afterEach(() => {
  for (const directory of temporary.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/** Runs a report job step with GitHub responses supplied by the fixture. */
function runStep(script: string, env: Record<string, string>, heads: string, pulls = "[]", comments = "[]") {
  const directory = mkdtempSync(path.join(tmpdir(), "preview-step-"));
  temporary.push(directory);
  const gh = path.join(directory, "gh");
  const created = path.join(directory, "check-run");
  const commentCall = path.join(directory, "comment-call");
  writeFileSync(gh, `#!/bin/sh
if [ "$2" = "-X" ]; then
  printf '%s\\n' "$@" > "$COMMENT_CALL"
  exit 0
fi
case "$2" in
  */branches-where-head) [ "$HEADS" = error ] && exit 1; echo "$HEADS" ;;
  */pulls) [ "$PULLS" = error ] && exit 1; echo "$PULLS" ;;
  */check-runs) printf '%s\\n' "$@" > "$CREATED" ;;
  */comments) printf '%s\\n' "$COMMENTS" ;;
  *) exit 1 ;;
esac
`);
  chmodSync(gh, 0o755);
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, GITHUB_REPOSITORY: "example/repo",
      SHA: "a".repeat(40), HEADS: heads, PULLS: pulls, COMMENTS: comments, CREATED: created, COMMENT_CALL: commentCall, ...env },
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout,
    checkRun: existsSync(created) ? readFileSync(created, "utf8").split("\n") : [],
    commentCall: existsSync(commentCall) ? readFileSync(commentCall, "utf8") : "",
  };
}

const mergedPull = { number: 42, merged_at: "2026-11-28T00:00:00Z", head: { sha: "a".repeat(40), repo: { full_name: "example/repo" } } };

describe("Preview smoke workflow", () => {
  it("runs only for the successful deployment status", () => {
    expect(receiver).toMatch(/^on:\n {2}status:\n\n/m);
    expect(job("target")).toContain(`if: ${filter}`);
    expect(job("report")).toContain(`if: \${{ always() && ${filter} }}`);
  });

  it("keeps unrelated statuses from cancelling a queued probe", () => {
    expect(receiver).toContain("group: preview-smoke-${{ github.event.sha }}-${{ github.event.context }}-${{ github.event.state }}");
  });

  it("never expands an expression inside a shell script", () => {
    const blocks = scripts(receiver);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block).not.toContain("${{");
    }
    for (const [, inline] of receiver.matchAll(/^ +run: (?!\|)(.*)$/gm)) {
      expect(inline).not.toContain("${{");
    }
  });

  it("never builds the app", () => {
    expect(receiver).not.toMatch(/next build|next start|wrangler dev|opennextjs-cloudflare|pnpm/);
  });

  it("checks the branch head before running the commit's scripts", () => {
    expect(job("smoke")).toContain("needs: target");
    expect(job("smoke")).toContain("if: needs.target.outputs.base_url != ''");
  });

  it.each([
    ["a passing probe of a branch head", "success", "1", "success"],
    ["a branch that moved during the probe", "success", "0", "failure"],
    ["a failed branch lookup", "success", "error", "failure"],
    ["a failed probe", "failure", "1", "failure"],
    ["a probe that never ran", "skipped", "1", "failure"],
    ["a cancelled probe", "cancelled", "1", "failure"],
  ])("creates a completed check run for %s", (_name, smoke, heads, conclusion) => {
    const [report] = scripts(job("report"));
    const result = runStep(report, { SMOKE_RESULT: smoke, TARGET_RESULT: "success", BASE_URL: "https://example.test" }, heads);
    expect(result.status).toBe(0);
    expect(result.checkRun).toContain("name=Cloudflare Preview smoke");
    expect(result.checkRun).toContain(`head_sha=${"a".repeat(40)}`);
    expect(result.checkRun).toContain("status=completed");
    expect(result.checkRun).toContain(`conclusion=${conclusion}`);
  });

  it.each([
    ["before probing", "skipped", ""],
    ["during probing", "success", "https://example.test"],
  ])("skips reporting when a PR merged and its branch disappeared %s", (_name, smoke, url) => {
    const [report] = scripts(job("report"));
    const result = runStep(report, { SMOKE_RESULT: smoke, TARGET_RESULT: "success", BASE_URL: url }, "0", JSON.stringify([mergedPull]));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("::notice::");
    expect(result.checkRun).toEqual([]);
  });

  it.each([
    ["no pull request", "[]"],
    ["an open pull request", JSON.stringify([{ ...mergedPull, merged_at: null }])],
    ["a merged pull request for a different head", JSON.stringify([{ ...mergedPull, head: { ...mergedPull.head, sha: "b".repeat(40) } }])],
    ["a failed pull request lookup", "error"],
  ])("fails a missing branch with %s", (_name, pulls) => {
    const [report] = scripts(job("report"));
    const result = runStep(report, { SMOKE_RESULT: "skipped", TARGET_RESULT: "success", BASE_URL: "" }, "0", pulls);
    expect(result.status).toBe(1);
    expect(result.checkRun).toContain("conclusion=failure");
  });

  it("reports with no checkout or artifact that could fail first", () => {
    expect(job("report")).not.toMatch(/^\s*(- )?uses:/m);
    expect(job("report")).toContain("checks: write");
    expect(job("report")).toContain("pull-requests: write");
  });

  it("posts a sticky PR comment with the branch preview URL and updates it in place", () => {
    const [, upsertComment] = scripts(job("report"));
    const openPull = {
      number: 99,
      state: "open",
      head: { ref: "feat/mobile-menu-drawer", sha: "a".repeat(40), repo: { full_name: "example/repo" } },
    };
    const env = {
      BASE_URL: "https://8f8fcbf8.preview.atlens.app",
      SMOKE_RESULT: "success",
      RUN_URL: "https://github.com/example/repo/actions/runs/1",
    };

    const created = runStep(upsertComment, env, "1", JSON.stringify([openPull]), "[]");
    expect(created.status).toBe(0);
    expect(created.commentCall).toContain("POST");
    expect(created.commentCall).toContain("repos/example/repo/issues/99/comments");
    expect(created.commentCall).toContain("https://feat-mobile-menu-drawer.preview.atlens.app");
    expect(created.commentCall).toContain("https://8f8fcbf8.preview.atlens.app");

    const existing = [{ id: 777, user: { login: "github-actions[bot]" }, body: "<!-- atlens-preview-comment -->\nold" }];
    const updated = runStep(upsertComment, env, "1", JSON.stringify([openPull]), JSON.stringify(existing));
    expect(updated.status).toBe(0);
    expect(updated.commentCall).toContain("PATCH");
    expect(updated.commentCall).toContain("repos/example/repo/issues/comments/777");
  });

  it("skips posting a preview comment for fork or closed PRs", () => {
    const [, upsertComment] = scripts(job("report"));
    const env = {
      BASE_URL: "https://8f8fcbf8.preview.atlens.app",
      SMOKE_RESULT: "success",
      RUN_URL: "https://github.com/example/repo/actions/runs/1",
    };
    const pulls = [
      { number: 10, state: "closed", head: { ref: "feat/a", sha: "a".repeat(40), repo: { full_name: "example/repo" } } },
      { number: 11, state: "open", head: { ref: "feat/b", sha: "a".repeat(40), repo: { full_name: "fork/repo" } } },
    ];
    const result = runStep(upsertComment, env, "1", JSON.stringify(pulls), "[]");
    expect(result.status).toBe(0);
    expect(result.commentCall).toBe("");
  });

  it("leaves the Cloudflare build command unchanged until the Preview command is switched", () => {
    const { scripts: commands } = JSON.parse(read("package.json"));
    expect(commands["prebuild:cf"]).toBeUndefined();
    expect(commands["postbuild:cf"]).toBeUndefined();
  });

  it("switches off only the local workerd smoke job", () => {
    expect(read(".github/workflows/cf-smoke.yml")).toContain("if: vars.CF_PREVIEW_VALIDATION != 'true'");
    for (const name of ["e2e", "text-fit-check"]) {
      expect(read(`.github/workflows/${name}.yml`)).not.toContain("CF_PREVIEW_VALIDATION");
    }
  });
});
