import { supporterClaimResponseSchema, type SupporterClaimSubmission } from "./supporter-claim-contract";

export async function submitSupporterClaim(payload: SupporterClaimSubmission): Promise<void> {
  const res = await fetch("/api/supporter-claim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = data && typeof data === "object" && "error" in data ? String(data.error) : "request_failed";
    throw new Error(error);
  }
  supporterClaimResponseSchema.parse(data);
}
