import path from "node:path";
import { fileURLToPath } from "node:url";

export const COMMENT_MARKER = "<!-- atlens-preview-comment -->";
const BOT_LOGIN = "github-actions[bot]";
const GITHUB_API = "https://api.github.com";

export interface PreviewCommentInput {
  repository: string;
  sha: string;
  baseUrl: string;
  smokeResult: string;
  runUrl: string;
}

interface PullRequestSummary {
  number: number;
  state: string;
  head: {
    ref: string;
    sha: string;
    repo: { full_name: string } | null;
  };
}

interface IssueComment {
  id: number;
  body?: string;
  user?: { login?: string } | null;
}

/** Matches Cloudflare Workers Preview's DNS label sanitization for branch names up to 63 chars. */
export function branchSlug(branch: string): string | null {
  const slug = branch.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.length > 0 && slug.length <= 63 ? slug : null;
}

export function branchPreviewUrl(branch: string, baseUrl: string): string | null {
  const slug = branchSlug(branch);
  if (!slug) {
    return null;
  }
  const host = new URL(baseUrl).hostname;
  const dot = host.indexOf(".");
  if (dot === -1) {
    return null;
  }
  return `https://${slug}.${host.slice(dot + 1)}`;
}

export function formatPreviewComment({
  branch,
  baseUrl,
  sha,
  smokeResult,
  runUrl,
}: {
  branch: string;
  baseUrl: string;
  sha: string;
  smokeResult: string;
  runUrl: string;
}): string {
  const branchUrl = branchPreviewUrl(branch, baseUrl);
  const shortSha = sha.slice(0, 7);
  const smokeLabel = smokeResult === "success" ? "Passed" : smokeResult;

  if (branchUrl) {
    return [
      COMMENT_MARKER,
      `**Preview:** ${branchUrl}`,
      "",
      "| Deployment | Commit | Smoke |",
      "| --- | --- | --- |",
      `| ${baseUrl} | \`${shortSha}\` | [${smokeLabel}](${runUrl}) |`,
    ].join("\n");
  }

  return [
    COMMENT_MARKER,
    `**Preview:** ${baseUrl}`,
    "",
    "| Commit | Smoke |",
    "| --- | --- |",
    `| \`${shortSha}\` | [${smokeLabel}](${runUrl}) |`,
  ].join("\n");
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

async function fetchJson<T>(url: string, headers: Record<string, string>, send: typeof fetch): Promise<T> {
  const response = await send(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} for ${url}`);
  }
  return (await response.json()) as T;
}

export async function upsertPreviewComment(
  input: PreviewCommentInput & { token: string },
  send: typeof fetch = fetch,
): Promise<{ action: "created" | "updated" | "skipped"; prNumber?: number }> {
  const headers = githubHeaders(input.token);
  const pulls = await fetchJson<PullRequestSummary[]>(
    `${GITHUB_API}/repos/${input.repository}/commits/${input.sha}/pulls?per_page=100`,
    headers,
    send,
  );
  const pr = pulls.find(
    (item) =>
      item.state === "open" &&
      item.head.sha === input.sha &&
      item.head.repo?.full_name === input.repository,
  );
  if (!pr) {
    return { action: "skipped" };
  }

  const body = formatPreviewComment({
    branch: pr.head.ref,
    baseUrl: input.baseUrl,
    sha: input.sha,
    smokeResult: input.smokeResult,
    runUrl: input.runUrl,
  });

  const comments = await fetchJson<IssueComment[]>(
    `${GITHUB_API}/repos/${input.repository}/issues/${pr.number}/comments?per_page=100`,
    headers,
    send,
  );
  const existing = comments.find(
    (comment) => comment.user?.login === BOT_LOGIN && comment.body?.includes(COMMENT_MARKER),
  );

  const method = existing ? "PATCH" : "POST";
  const endpoint = existing
    ? `${GITHUB_API}/repos/${input.repository}/issues/comments/${existing.id}`
    : `${GITHUB_API}/repos/${input.repository}/issues/${pr.number}/comments`;

  const response = await send(endpoint, {
    method,
    headers,
    body: JSON.stringify({ body }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} on ${method} ${endpoint}`);
  }
  return { action: existing ? "updated" : "created", prNumber: pr.number };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { GH_TOKEN: token, GITHUB_REPOSITORY: repository, SHA: sha, BASE_URL: baseUrl,
    SMOKE_RESULT: smokeResult, RUN_URL: runUrl } = process.env;
  if (!token || !repository || !sha || !baseUrl || !smokeResult || !runUrl) {
    throw new Error("Missing required environment variables for preview PR comment");
  }
  await upsertPreviewComment({ token, repository, sha, baseUrl, smokeResult, runUrl });
}
