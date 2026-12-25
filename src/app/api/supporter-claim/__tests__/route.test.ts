import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isRateLimited: vi.fn(),
  isOverDailyCap: vi.fn(),
  isOverGlobalDailyCap: vi.fn(),
}));

vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/rate-limit")>(),
  isRateLimited: mocks.isRateLimited,
  isOverDailyCap: mocks.isOverDailyCap,
  isOverGlobalDailyCap: mocks.isOverGlobalDailyCap,
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const env = process.env as Record<string, string | undefined>;
const { POST } = await import("../route");

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/supporter-claim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.isRateLimited.mockReset().mockResolvedValue(false);
  mocks.isOverDailyCap.mockReset().mockResolvedValue(false);
  mocks.isOverGlobalDailyCap.mockReset().mockResolvedValue(false);
  mockFetch.mockReset().mockImplementation(async () => new Response(JSON.stringify({ number: 12 }), { status: 201 }));
  env.GITHUB_TOKEN = "test-token";
  env.GITHUB_FEEDBACK_REPO = "sentacraft/atlens-pipeline";
  env.GITHUB_FEEDBACK_ASSIGNEES = "maintainer";
});

afterEach(() => {
  vi.clearAllMocks();
  delete env.GITHUB_FEEDBACK_ASSIGNEES;
});

describe("POST /api/supporter-claim", () => {
  it("files a private GitHub issue with neutralized mentions and supporter-claim label", async () => {
    const res = await POST(makeRequest({ name: "@sillycon", source: "dialog", channel: "alipay" }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "sent" });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/sentacraft/atlens-pipeline/issues");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const issue = JSON.parse(init.body as string) as { title: string; body: string; labels: string[]; assignees: string[] };
    expect(issue.labels).toEqual(["supporter-claim"]);
    expect(issue.assignees).toEqual(["maintainer"]);
    expect(issue.title).not.toMatch(/@[a-z]/i);
    expect(issue.body).toContain("**Source:** dialog");
    expect(issue.body).toContain("**Channel:** alipay");
    expect(issue.body).not.toMatch(/@[a-z]/i);
  });

  it("silently accepts honeypot submissions without hitting quotas or GitHub", async () => {
    const res = await POST(makeRequest({ name: "Bot", source: "about", website: "https://bot.example" }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "sent" });
    expect(mocks.isOverDailyCap).not.toHaveBeenCalled();
    expect(mocks.isOverGlobalDailyCap).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and invalid payloads", async () => {
    expect((await POST(makeRequest("{broken"))).status).toBe(400);

    const linkRes = await POST(makeRequest({ name: "spam.com", source: "dialog" }));
    expect(linkRes.status).toBe(400);
    await expect(linkRes.json()).resolves.toEqual({ error: "name_contains_link" });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("enforces edge rate limit, per-IP daily cap, and sitewide daily cap", async () => {
    mocks.isRateLimited.mockResolvedValueOnce(true);
    expect((await POST(makeRequest({ name: "Alice", source: "dialog" }))).status).toBe(429);
    expect(mocks.isRateLimited).toHaveBeenCalledWith(expect.any(Request), "supporterClaim");

    mocks.isOverDailyCap.mockResolvedValueOnce(true);
    expect((await POST(makeRequest({ name: "Alice", source: "dialog" }))).status).toBe(429);
    expect(mocks.isOverGlobalDailyCap).not.toHaveBeenCalled();

    mocks.isOverGlobalDailyCap.mockResolvedValueOnce(true);
    expect((await POST(makeRequest({ name: "Alice", source: "about" }))).status).toBe(429);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns 500 when GitHub config is missing, 503 when KV throws, and 502 on GitHub failure", async () => {
    delete env.GITHUB_TOKEN;
    expect((await POST(makeRequest({ name: "Alice", source: "dialog" }))).status).toBe(500);

    env.GITHUB_TOKEN = "test-token";
    mocks.isOverDailyCap.mockRejectedValueOnce(new Error("KV down"));
    expect((await POST(makeRequest({ name: "Alice", source: "dialog" }))).status).toBe(503);

    mockFetch.mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));
    expect((await POST(makeRequest({ name: "Alice", source: "dialog" }))).status).toBe(502);
  });
});
