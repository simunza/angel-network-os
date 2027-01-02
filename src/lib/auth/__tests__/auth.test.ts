import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "@/lib/auth/client-ip";
import { sanitizeNextPath } from "@/lib/auth/next-path";
import { createRateLimiter } from "@/lib/auth/rate-limit";
import { extractCandidateSlug, resolveLinkBaseUrl } from "@/lib/auth/tenant";
import {
  DEVELOPMENT_SECRET,
  getAuthSecret,
  resetEnvCache,
} from "@/lib/env";

describe("auth helpers", () => {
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

  it("extracts the first valid IPv4 or IPv6 address and rejects invalid text", () => {
    expect(clientIp("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(clientIp(" 2001:db8::1 , 203.0.113.7 ")).toBe("2001:db8::1");
    expect(clientIp("not-an-ip")).toBeNull();
    expect(clientIp("")).toBeNull();
    expect(clientIp(null)).toBeNull();
    expect(clientIp(undefined)).toBeNull();
  });
});

describe("auth secret", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("throws in production when AUTH_SECRET uses the development default", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", DEVELOPMENT_SECRET);
    resetEnvCache();
    expect(() => getAuthSecret()).toThrow(
      "Set AUTH_SECRET before running in production."
    );
  });

  it("accepts a custom 32+ character secret in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "a-real-production-secret-with-at-least-32-chars");
    resetEnvCache();
    expect(getAuthSecret()).toBe(
      "a-real-production-secret-with-at-least-32-chars"
    );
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
