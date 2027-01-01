import { describe, expect, it } from "vitest";
import { contentDisposition } from "@/lib/storage/s3";

describe("contentDisposition", () => {
  it("keeps accented and dashed names usable in storage responses", () => {
    expect(contentDisposition("inline", "Café – deck (1).pdf")).toBe(
      "inline; filename=\"Caf_ _ deck (1).pdf\"; filename*=UTF-8''Caf%C3%A9%20%E2%80%93%20deck%20%281%29.pdf"
    );
  });

  it("supports attachment dispositions", () => {
    expect(contentDisposition("attachment", "report.pdf")).toBe(
      "attachment; filename=\"report.pdf\"; filename*=UTF-8''report.pdf"
    );
  });

  it("replaces quotes and backslashes in the ASCII fallback", () => {
    expect(contentDisposition("inline", 'a"b\\c.pdf')).toBe(
      "inline; filename=\"a_b_c.pdf\"; filename*=UTF-8''a%22b%5Cc.pdf"
    );
  });
});
