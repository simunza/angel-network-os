import { describe, expect, it } from "vitest";
import {
  MAGIC_LINK_TTL_MS,
  SESSION_TTL_MS,
  generateOpaqueToken,
  hashToken,
  sanitizeNextPath,
} from "@/lib/auth/tokens";
import { createRateLimiter } from "@/lib/auth/rate-limit";
import { extractCandidateSlug, resolveLinkBaseUrl } from "@/lib/auth/tenant";

describe("auth tokens and helpers", () => {
  it("generates unique opaque tokens and deterministic SHA-256 hashes", () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(32);
    expect(hashToken(t1)).toBe(hashToken(t1));
    expect(hashToken(t1)).not.toBe(hashToken(t2));
    expect(hashToken(t1)).toHaveLength(64);
  });

  it("uses 15-minute magic links and 30-day sessions", () => {
    expect(MAGIC_LINK_TTL_MS).toBe(15 * 60 * 1000);
    expect(SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("sanitizes post-login redirect paths against open redirects", () => {
    expect(sanitizeNextPath("/deals/123?tab=notes")).toBe("/deals/123?tab=notes");
    expect(sanitizeNextPath("/admin/import")).toBe("/admin/import");
    expect(sanitizeNextPath("https://evil.example/steal")).toBe("/");
    expect(sanitizeNextPath("//evil.example")).toBe("/");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeNextPath(null)).toBe("/");
  });

  it.each([
    "/\\evil.example",
    "/\\/evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "/%2e//evil.example",
  ])("keeps %j on the platform", (next) => {
    const target = new URL(sanitizeNextPath(next), "https://deals.example.org");
    expect(target.origin).toBe("https://deals.example.org");
  });
});

describe("sliding-window rate limiter", () => {
  it("blocks attempts beyond the configured limit until window expires", () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({
      maxRequests: 2,
      windowMs: 60_000,
      now: () => now,
    });

    expect(limiter.check("ip:1.2.3.4").allowed).toBe(true);
    expect(limiter.check("ip:1.2.3.4").allowed).toBe(true);
    expect(limiter.check("ip:1.2.3.4").allowed).toBe(false);
    expect(limiter.check("ip:5.6.7.8").allowed).toBe(true);

    now += 61_000;
    expect(limiter.check("ip:1.2.3.4").allowed).toBe(true);
  });
});

describe("email link base URL", () => {
  const appUrl = "https://deals.example.org";

  it("uses APP_URL, including its protocol", () => {
    expect(resolveLinkBaseUrl(appUrl, "lakeside", "deals.example.org")).toBe(appUrl);
    expect(resolveLinkBaseUrl(appUrl, "lakeside", null)).toBe(appUrl);
  });

  it("keeps the network's own subdomain of APP_URL", () => {
    expect(
      resolveLinkBaseUrl(appUrl, "lakeside", "Lakeside.deals.example.org")
    ).toBe("https://lakeside.deals.example.org");
    expect(
      resolveLinkBaseUrl("http://localhost:3000", "demo", "demo.localhost:3000")
    ).toBe("http://demo.localhost:3000");
  });

  it.each([
    "evil.example",
    "lakeside.evil.example",
    "other.deals.example.org",
    "lakeside.deals.example.org.evil.example",
    "lakeside.deals.example.org:8443",
    "evil.example/lakeside.deals.example.org",
  ])("ignores the unrecognized host %s", (host) => {
    expect(resolveLinkBaseUrl(appUrl, "lakeside", host)).toBe(appUrl);
  });
});

describe("tenant host slug extraction", () => {
  it("extracts subdomain slug for demo.localhost and custom subdomains", () => {
    expect(extractCandidateSlug("demo.localhost:3000")).toBe("demo");
    expect(extractCandidateSlug("lakeside.angelnetwork.org")).toBe("lakeside");
    expect(extractCandidateSlug("localhost:3000")).toBeNull();
    expect(extractCandidateSlug("127.0.0.1:3000")).toBeNull();
  });
});
