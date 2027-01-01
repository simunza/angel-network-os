import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  resolvePublicNetwork: vi.fn(),
  sendMagicLinkEmail: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
  },
  getSql: () => ({ end: vi.fn() }),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

vi.mock("@/lib/auth/tenant", () => ({
  resolvePublicNetwork: mocks.resolvePublicNetwork,
  resolveLinkBaseUrl: (appUrl: string) => appUrl,
}));

vi.mock("@/lib/auth/mailer", () => ({
  sendMagicLinkEmail: mocks.sendMagicLinkEmail,
}));

import { requestMagicLinkAction } from "@/app/login/actions";
import {
  magicLinkEmailLimiter,
  magicLinkIpLimiter,
} from "@/lib/auth/rate-limit";

function formDataWith(email: string): FormData {
  const formData = new FormData();
  formData.set("email", email);
  return formData;
}

function chainableSelect(rows: unknown[]) {
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => rows),
      })),
    })),
  };
}

describe("requestMagicLinkAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolvePublicNetwork.mockResolvedValue({
      id: "network-1",
      name: "Lakeside Angel Network",
      slug: "demo",
    });
    mocks.sendMagicLinkEmail.mockResolvedValue({
      delivered: false,
      reason: "provider_error",
    });
    mocks.insert.mockReturnValue({ values: vi.fn(async () => []) });
    magicLinkIpLimiter.reset("ip:local");
  });

  it("returns the same generic message when the address has no account", async () => {
    mocks.select.mockReturnValue(chainableSelect([]));
    magicLinkEmailLimiter.reset("email:nobody@example.org");

    const state = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith("nobody@example.org")
    );

    expect(state.status).toBe("sent");
    expect(state.message).toBe(
      "If an active account matches that email address, a sign-in link has been sent. It expires in 15 minutes."
    );
    expect(mocks.sendMagicLinkEmail).not.toHaveBeenCalled();
  });

  it("returns the same generic message when sending fails for a real account", async () => {
    const email = "admin@example.org";
    mocks.select.mockReturnValue(
      chainableSelect([{ id: "user-1", email, status: "active" }])
    );
    magicLinkEmailLimiter.reset(`email:${email}`);

    const state = await requestMagicLinkAction(
      { status: "idle", message: "" },
      formDataWith(email)
    );

    expect(state.status).toBe("sent");
    expect(state.message).toBe(
      "If an active account matches that email address, a sign-in link has been sent. It expires in 15 minutes."
    );
    expect(mocks.sendMagicLinkEmail).toHaveBeenCalledOnce();
  });
});
