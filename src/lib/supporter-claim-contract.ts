import { z } from "zod";

export const MAX_SUPPORTER_NAME_LENGTH = 40;

const SCHEME_OR_WWW_RE = /(?:https?:\/\/|www\.)/i;
const BARE_DOMAIN_RE =
  /(?:^|[\s([{"'@/])[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:com|cn|net|org|io|app|dev|ai|co|cc|me|tv|gg|xyz|top|vip|shop|store|site|online|info|biz|pro|club|tech|ink|fun|icu|hk|tw|jp|uk|de|fr|ru|kr|us|ca|au|eu|ly|to|gl|is|im|be|sh|so|vc)(?=$|[\s)\]}"',.;:!?/])/i;
const DOMAIN_WITH_PATH_RE = /[a-z0-9-]+\.[a-z]{2,}\/\S+/i;

export function containsDisallowedLink(value: string): boolean {
  return SCHEME_OR_WWW_RE.test(value) || BARE_DOMAIN_RE.test(value) || DOMAIN_WITH_PATH_RE.test(value);
}

// Issue messages are the error codes the route returns and the client maps to copy.
export const supporterClaimSchema = z.object({
  name: z
    .string({ error: "empty_name" })
    .transform((value) => value.replace(/[\r\n\t]+/g, " ").trim())
    .refine((value) => Array.from(value).length > 0, { error: "empty_name" })
    .refine((value) => Array.from(value).length <= MAX_SUPPORTER_NAME_LENGTH, { error: "name_too_long" })
    .refine((value) => !containsDisallowedLink(value), { error: "name_contains_link" }),
  source: z.enum(["dialog", "about"], { error: "invalid_source" }),
  channel: z.enum(["alipay", "wechat", "kofi"]).optional(),
  // Honeypot field left hidden from visitors; bots that fill it are silently accepted.
  website: z.string().max(200).optional(),
});

export const supporterClaimResponseSchema = z.object({
  status: z.literal("sent"),
});

export type SupporterClaimSubmission = z.input<typeof supporterClaimSchema>;
export type ParsedSupporterClaim = z.output<typeof supporterClaimSchema>;
export type SupporterClaimSource = ParsedSupporterClaim["source"];
