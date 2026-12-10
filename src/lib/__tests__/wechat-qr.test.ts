import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALIPAY_QR_SRC, WECHAT_QR_SRC } from "../support";

describe("the tip code images", () => {
  it.each([WECHAT_QR_SRC, ALIPAY_QR_SRC])("keeps %s small enough to show quickly in the support dialog", (src) => {
    // Images are served unoptimized, so a new code dropped in at full size would reach every visitor as is.
    const { size } = statSync(path.join(process.cwd(), "public", src));
    expect(size).toBeLessThan(60_000);
  });
});
