#!/usr/bin/env node
// Exercises POST /api/feedback on local workerd (cf-smoke.yml) with an intentionally invalid
// GITHUB_TOKEN so the real D1 claim, KV cap, and workerd fetch() options run without filing an issue.
import { randomUUID } from "node:crypto";

const rawBase = process.env.BASE_URL;
if (!rawBase) {
  console.error("✗ BASE_URL is required (e.g. http://localhost:8787).");
  process.exit(1);
}

const baseUrl = new URL(rawBase);
if (baseUrl.hostname !== "localhost" && baseUrl.hostname !== "127.0.0.1") {
  console.error(`✗ Refusing to run feedback smoke against non-local host: ${baseUrl.hostname}`);
  process.exit(1);
}

const BASE_URL = rawBase.replace(/\/$/, "");
const TIMEOUT_MS = 15_000;

async function fetchJson(path, init = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Keep raw text for diagnostics below.
  }
  return { status: res.status, json, text };
}

async function main() {
  const ready = await fetchJson("/api/feedback");
  if (ready.status !== 200 || ready.json?.ready !== true) {
    console.error(`✗ GET /api/feedback expected ready=true, got ${ready.status}: ${ready.text}`);
    process.exit(1);
  }

  const submissionId = randomUUID();
  const post = await fetchJson("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      submissionId,
      type: "general",
      description: "cf-smoke runtime check (expected 401 from GitHub with dummy token)",
    }),
  });

  // A dummy token must reach GitHub and fail with 401 -> 502 { status: "failed", error: "github_api_error" }.
  // A workerd fetch TypeError returns error="submission_uncertain"; missing D1 tables return 503.
  if (post.status !== 502 || post.json?.status !== "failed" || post.json?.error !== "github_api_error") {
    console.error(
      `✗ POST /api/feedback expected 502 { status: "failed", error: "github_api_error" }, ` +
        `got ${post.status}: ${post.text}`
    );
    process.exit(1);
  }

  const lookup = await fetchJson(`/api/feedback?submissionId=${encodeURIComponent(submissionId)}`);
  if (lookup.status !== 200 || lookup.json?.status !== "failed") {
    console.error(
      `✗ GET /api/feedback?submissionId=... expected 200 { status: "failed" }, ` +
        `got ${lookup.status}: ${lookup.text}`
    );
    process.exit(1);
  }

  console.log("✓ POST /api/feedback workerd smoke passed (D1 + KV + GitHub 401 roundtrip).");
}

main().catch((err) => {
  console.error(`✗ Feedback smoke crashed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
