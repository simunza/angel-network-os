import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resendSend: vi.fn(),
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.resendSend };
  },
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: mocks.createTransport },
}));

import { sendTransactionalEmail } from "@/lib/email/send";
import { resetEnvCache } from "@/lib/env";

const RECIPIENT = "founder@example.org";

describe("sendTransactionalEmail", () => {
  beforeEach(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_SMTP_URL;
    vi.stubEnv("NODE_ENV", "test");
    resetEnvCache();
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reports not_configured when no provider is set", async () => {
    const result = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    expect(result).toEqual({ delivered: false, reason: "not_configured" });
    expect(mocks.resendSend).not.toHaveBeenCalled();
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("treats RESEND_API_KEY=replace-me as no provider", async () => {
    process.env.RESEND_API_KEY = "replace-me";
    resetEnvCache();

    const result = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    expect(result).toEqual({ delivered: false, reason: "not_configured" });
    expect(mocks.resendSend).not.toHaveBeenCalled();
  });

  it("reports provider_error when SMTP fails outside production", async () => {
    process.env.MAIL_SMTP_URL = "smtp://127.0.0.1:1025";
    vi.stubEnv("NODE_ENV", "development");
    resetEnvCache();
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockRejectedValueOnce(new Error("socket closed"));

    const result = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    expect(result).toEqual({ delivered: false, reason: "provider_error" });
    expect(mocks.resendSend).not.toHaveBeenCalled();
  });

  it("gives SMTP 10-second connection, greeting and socket timeouts", async () => {
    process.env.MAIL_SMTP_URL = "smtp://127.0.0.1:1025";
    vi.stubEnv("NODE_ENV", "development");
    resetEnvCache();
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockResolvedValueOnce({ messageId: "mailpit-1" });

    const result = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    expect(result).toEqual({
      delivered: true,
      provider: "smtp",
      messageId: "mailpit-1",
    });
    expect(mocks.createTransport).toHaveBeenCalledWith({
      url: "smtp://127.0.0.1:1025",
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
  });

  it("reports provider_error when Resend returns an error and when it throws", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    resetEnvCache();

    mocks.resendSend.mockResolvedValueOnce({
      data: null,
      error: { message: "rate limited", name: "rate_limit_exceeded" },
    });
    const returnedError = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });
    expect(returnedError).toEqual({ delivered: false, reason: "provider_error" });

    mocks.resendSend.mockRejectedValueOnce(new Error("network down"));
    const thrownError = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });
    expect(thrownError).toEqual({ delivered: false, reason: "provider_error" });
  });

  it("returns the provider's message ID on success", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    resetEnvCache();
    mocks.resendSend.mockResolvedValueOnce({
      data: { id: "re_abc123" },
      error: null,
    });

    const result = await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    expect(result).toEqual({
      delivered: true,
      provider: "resend",
      messageId: "re_abc123",
    });
  });

  it("never logs the recipient's address", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    process.env.MAIL_SMTP_URL = "smtp://127.0.0.1:1025";
    vi.stubEnv("NODE_ENV", "development");
    resetEnvCache();
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockRejectedValueOnce(new Error("SMTP failed"));

    await sendTransactionalEmail({
      toEmail: RECIPIENT,
      subject: "Hi",
      text: "Body",
    });

    const logged = [...errorSpy.mock.calls, ...infoSpy.mock.calls]
      .flat()
      .map(String)
      .join(" ");
    expect(logged).not.toContain(RECIPIENT);
  });
});
