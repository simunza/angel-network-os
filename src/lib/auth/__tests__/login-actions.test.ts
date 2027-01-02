import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestHeaders: new Headers({
    host: "localhost:3000",
    "x-forwarded-for": "203.0.113.10",
  }),
  afterTasks: [] as Array<() => Promise<void> | void>,
  sendSignInLink: vi.fn(),
  redeemSignInLink: vi.fn(),
  getCurrentSession: vi.fn(),
  revokeCurrentSession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => mocks.requestHeaders,
}));

vi.mock("next/server", () => ({
  after: (cb: () => Promise<void> | void) => {
    mocks.afterTasks.push(cb);
  },
}));

vi.mock("@/lib/auth/sign-in", () => ({
  sendSignInLink: mocks.sendSignInLink,
  redeemSignInLink: mocks.redeemSignInLink,
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentSession: mocks.getCurrentSession,
  revokeCurrentSession: mocks.revokeCurrentSession,
}));

import { confirmSignInAction, requestMagicLinkAction } from "@/app/login/actions";
import {
  magicLinkEmailLimiter,
  magicLinkIpLimiter,
} from "@/lib/auth/rate-limit";

function formDataWith(email: string, next?: string): FormData {
  const formData = new FormData();
  formData.set("email", email);
  if (next) formData.set("next", next);
  return formData;
}

describe("requestMagicLinkAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.afterTasks.length = 0;
    mocks.requestHeaders = new Headers({
      host: "localhost:3000",
      "x-forwarded-for": "203.0.113.10",
    });
    mocks.sendSignInLink.mockResolvedValue(undefined);
    magicLinkIpLimiter.reset("ip:203.0.113.10");
    magicLinkIpLimiter.reset("ip:203.0.113.11");
    magicLinkIpLimiter.reset("ip:203.0.113.12");
  });

  it("returns the same generic message for any valid address and schedules sendSignInLink in after()", async () => {
    magicLinkEmailLimiter.reset("email:nobody@example.org");
    magicLinkEmailLimiter.reset("email:admin@example.org");

    const unknownState = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith("nobody@example.org")
    );
    const knownState = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith("admin@example.org", "/deals")
    );

    expect(unknownState).toEqual(knownState);
    expect(knownState.status).toBe("sent");
    expect(knownState.message).toBe(
      "If an active account matches that email address, a sign-in link has been sent. It expires in 15 minutes."
    );
    expect(mocks.afterTasks).toHaveLength(2);
    expect(mocks.sendSignInLink).not.toHaveBeenCalled();

    for (const task of mocks.afterTasks) {
      await task();
    }
    expect(mocks.sendSignInLink).toHaveBeenCalledTimes(2);
    expect(mocks.sendSignInLink).toHaveBeenNthCalledWith(
      1,
      "nobody@example.org",
      "/",
      expect.any(Headers)
    );
    expect(mocks.sendSignInLink).toHaveBeenNthCalledWith(
      2,
      "admin@example.org",
      "/deals",
      expect.any(Headers)
    );
  });

  it("hides send failures from the visitor and logs only the error name without the address", async () => {
    const email = "secret-member@example.org";
    magicLinkEmailLimiter.reset(`email:${email}`);
    mocks.sendSignInLink.mockRejectedValueOnce(
      new TypeError(`SMTP failed for ${email} with token abc123`)
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const state = await requestMagicLinkAction(
        { status: "idle", message: "" },
        formDataWith(email)
      );

      expect(state.status).toBe("sent");
      expect(state.message).toBe(
        "If an active account matches that email address, a sign-in link has been sent. It expires in 15 minutes."
      );
      expect(mocks.afterTasks).toHaveLength(1);
      await mocks.afterTasks[0]();

      expect(errorSpy).toHaveBeenCalledWith("[auth] sign-in link failed: TypeError");
      const loggedText = errorSpy.mock.calls.flat().join(" ");
      expect(loggedText).not.toContain(email);
      expect(loggedText).not.toContain("abc123");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("enforces the per-email rate limit", async () => {
    const email = "limited-email@example.org";
    magicLinkEmailLimiter.reset(`email:${email}`);

    // Use distinct IPs so only the email limiter (5 per 15 min) triggers.
    for (let i = 0; i < 5; i++) {
      const ip = `203.0.113.${50 + i}`;
      magicLinkIpLimiter.reset(`ip:${ip}`);
      mocks.requestHeaders = new Headers({
        host: "localhost:3000",
        "x-forwarded-for": ip,
      });
      const res = await requestMagicLinkAction(
        { status: "idle", message: "" },
        formDataWith(email)
      );
      expect(res.status).toBe("sent");
    }

    const blockedIp = "203.0.113.99";
    magicLinkIpLimiter.reset(`ip:${blockedIp}`);
    mocks.requestHeaders = new Headers({
      host: "localhost:3000",
      "x-forwarded-for": blockedIp,
    });
    const blocked = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith(email)
    );
    expect(blocked.status).toBe("error");
    expect(blocked.message).toBe(
      "Too many sign-in attempts. Please wait a few minutes before trying again."
    );
  });

  it("enforces the per-IP rate limit", async () => {
    const ip = "203.0.113.11";
    magicLinkIpLimiter.reset(`ip:${ip}`);
    mocks.requestHeaders = new Headers({
      host: "localhost:3000",
      "x-forwarded-for": ip,
    });

    // Use distinct emails so only the IP limiter (10 per 15 min) triggers.
    for (let i = 0; i < 10; i++) {
      const email = `ip-test-${i}@example.org`;
      magicLinkEmailLimiter.reset(`email:${email}`);
      const res = await requestMagicLinkAction(
        { status: "idle", message: "" },
        formDataWith(email)
      );
      expect(res.status).toBe("sent");
    }

    const email11 = "ip-test-11@example.org";
    magicLinkEmailLimiter.reset(`email:${email11}`);
    const blocked = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith(email11)
    );
    expect(blocked.status).toBe("error");
    expect(blocked.message).toBe(
      "Too many sign-in attempts. Please wait a few minutes before trying again."
    );
  });
});

describe("confirmSignInAction", () => {
  const press = () => {
    const formData = new FormData();
    formData.set("token", "token-1");
    formData.set("next", "/deals/123");
    return confirmSignInAction(formData);
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("opens the page that was asked for, also on the second half of a double press", async () => {
    mocks.redeemSignInLink.mockResolvedValueOnce(true).mockResolvedValue(false);
    mocks.getCurrentSession.mockResolvedValue({ sessionId: "session-1" });
    await expect(press()).rejects.toThrow("redirect:/deals/123");
    await expect(press()).rejects.toThrow("redirect:/deals/123");
  });

  it("refuses a used link when nobody is signed in", async () => {
    mocks.redeemSignInLink.mockResolvedValue(false);
    mocks.getCurrentSession.mockResolvedValue(null);
    await expect(press()).rejects.toThrow("redirect:/login?error=invalid");
  });
});
