import { NextResponse } from "next/server";
import { isOverDailyCap, isOverGlobalDailyCap, isRateLimited, rateLimitedResponse } from "@/lib/rate-limit";
import { supporterClaimSchema, type ParsedSupporterClaim } from "@/lib/supporter-claim-contract";

const GITHUB_TIMEOUT_MS = 15_000;

function neutralizeMentions(value: string): string {
  return value.replace(/(^|[^a-z0-9_])@/gi, "$1@\u200b");
}

function buildIssue(payload: ParsedSupporterClaim): {
  title: string;
  body: string;
  labels: string[];
  assignees?: string[];
} {
  const safeName = neutralizeMentions(payload.name);
  const lines = [
    `**Name:** ${safeName}`,
    `**Source:** ${payload.source}`,
    ...(payload.channel ? [`**Channel:** ${payload.channel}`] : []),
    `**Submitted at:** ${new Date().toISOString()}`,
  ];
  const assignees = (process.env.GITHUB_FEEDBACK_ASSIGNEES ?? "")
    .split(",")
    .map((assignee) => assignee.trim())
    .filter(Boolean);

  return {
    title: `[Supporter] ${safeName}`,
    body: lines.join("\n"),
    labels: ["supporter-claim"],
    ...(assignees.length > 0 ? { assignees } : {}),
  };
}

/** Files a supporter credit name claim as a private GitHub issue for anyone; 400 invalid input, 429 rate limited or capped, 500 misconfigured, 502 GitHub failure, 503 quota unavailable. */
export async function POST(req: Request) {
  if (await isRateLimited(req, "supporterClaim")) {
    return rateLimitedResponse();
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = supporterClaimSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const payload = parsed.data;

  if (payload.website?.trim()) {
    return NextResponse.json({ status: "sent" });
  }

  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_FEEDBACK_REPO;
  if (!token || !repo) {
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  try {
    if (await isOverDailyCap(req, "supporterClaim")) {
      return rateLimitedResponse();
    }
    if (await isOverGlobalDailyCap(req, "supporterClaim")) {
      return rateLimitedResponse();
    }
  } catch {
    return NextResponse.json({ error: "quota_unavailable" }, { status: 503 });
  }

  try {
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      // workerd throws TypeError on redirect: "error" before compatibility_date 2026-12-22;
      // "manual" still blocks POST redirects and falls through to !ghRes.ok below.
      redirect: "manual",
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        // GitHub returns 403 without a User-Agent, and Workers' fetch sends none.
        "User-Agent": "atlens-supporter-claim",
      },
      body: JSON.stringify(buildIssue(payload)),
    });

    if (!ghRes.ok) {
      console.error("[supporter-claim] GitHub API error", { status: ghRes.status });
      return NextResponse.json({ error: "github_api_error" }, { status: 502 });
    }

    const result: unknown = await ghRes.json();
    if (
      typeof result !== "object" ||
      result === null ||
      !("number" in result) ||
      typeof result.number !== "number" ||
      !Number.isSafeInteger(result.number) ||
      result.number <= 0
    ) {
      throw new Error("Invalid GitHub issue response");
    }

    return NextResponse.json({ status: "sent" });
  } catch (error) {
    console.error("[supporter-claim] submission failed", {
      errorType: error instanceof Error ? error.name : "unknown",
      message: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: "submission_failed" }, { status: 502 });
  }
}
