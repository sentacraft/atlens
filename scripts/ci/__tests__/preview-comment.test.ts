import { describe, expect, it, vi } from "vitest";
import {
  COMMENT_MARKER,
  branchPreviewUrl,
  branchSlug,
  formatPreviewComment,
  upsertPreviewComment,
} from "../comment-preview.mts";

const SHA = "a".repeat(40);
const BASE_URL = "https://8f8fcbf8.preview.atlens.app";
const RUN_URL = "https://github.com/example/repo/actions/runs/1";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
}

describe("comment-preview", () => {
  it("sanitizes branch names into DNS-safe preview URLs and omits over-long names", () => {
    expect(branchSlug("feat/mobile-menu-drawer")).toBe("feat-mobile-menu-drawer");
    expect(branchSlug("Feat/Mixed_Case--123")).toBe("feat-mixed-case-123");
    expect(branchSlug("a".repeat(64))).toBeNull();
    expect(branchPreviewUrl("feat/mobile-menu-drawer", BASE_URL)).toBe(
      "https://feat-mobile-menu-drawer.preview.atlens.app",
    );
  });

  it("formats a sticky comment with branch preview URL first and fixed deployment URL in the table", () => {
    const body = formatPreviewComment({
      branch: "feat/mobile-menu-drawer",
      baseUrl: BASE_URL,
      sha: SHA,
      smokeResult: "success",
      runUrl: RUN_URL,
    });
    expect(body).toContain(COMMENT_MARKER);
    expect(body).toContain("**Preview:** https://feat-mobile-menu-drawer.preview.atlens.app");
    expect(body).toContain(`| ${BASE_URL} | \`aaaaaaa\` | [Passed](${RUN_URL}) |`);
  });

  it("creates a sticky comment for an open same-repo PR and updates it in place on subsequent runs", async () => {
    const openPull = {
      number: 99,
      state: "open",
      head: { ref: "feat/mobile-menu-drawer", sha: SHA, repo: { full_name: "example/repo" } },
    };

    const createFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse([openPull]))
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({ id: 500 }, 201));

    const created = await upsertPreviewComment(
      { token: "tok", repository: "example/repo", sha: SHA, baseUrl: BASE_URL, smokeResult: "success", runUrl: RUN_URL },
      createFetch,
    );
    expect(created).toEqual({ action: "created", prNumber: 99 });
    expect(createFetch).toHaveBeenLastCalledWith(
      "https://api.github.com/repos/example/repo/issues/99/comments",
      expect.objectContaining({ method: "POST" }),
    );

    const updateFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse([openPull]))
      .mockResolvedValueOnce(jsonResponse([
        { id: 777, user: { login: "github-actions[bot]" }, body: `${COMMENT_MARKER}\nold` },
      ]))
      .mockResolvedValueOnce(jsonResponse({ id: 777 }, 200));

    const updated = await upsertPreviewComment(
      { token: "tok", repository: "example/repo", sha: SHA, baseUrl: BASE_URL, smokeResult: "failure", runUrl: RUN_URL },
      updateFetch,
    );
    expect(updated).toEqual({ action: "updated", prNumber: 99 });
    expect(updateFetch).toHaveBeenLastCalledWith(
      "https://api.github.com/repos/example/repo/issues/comments/777",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("skips fork and closed PRs without touching comments", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse([
      { number: 10, state: "closed", head: { ref: "feat/a", sha: SHA, repo: { full_name: "example/repo" } } },
      { number: 11, state: "open", head: { ref: "feat/b", sha: SHA, repo: { full_name: "fork/repo" } } },
    ]));

    const result = await upsertPreviewComment(
      { token: "tok", repository: "example/repo", sha: SHA, baseUrl: BASE_URL, smokeResult: "success", runUrl: RUN_URL },
      send,
    );
    expect(result).toEqual({ action: "skipped" });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
