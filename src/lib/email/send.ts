import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getEnv } from "@/lib/env";

export interface SendEmailParams {
  toEmail: string;
  subject: string;
  text: string;
}

export type SendEmailResult =
  | { delivered: true; provider: "resend" | "smtp"; messageId: string | null }
  | { delivered: false; reason: "not_configured" | "provider_error" };

/**
 * Logs only the provider and the error's name. Provider error messages can
 * contain the recipient's address, so nothing else is logged.
 */
function logProviderFailure(
  provider: "resend" | "smtp",
  errorName: string | undefined
): void {
  console.error(`[mailer] ${provider} failed: ${errorName ?? "Error"}`);
}

/**
 * Sends a transactional email and reports what happened without throwing.
 * `delivered: true` means the provider accepted the message, not that it
 * reached the inbox.
 */
export async function sendTransactionalEmail(
  params: SendEmailParams
): Promise<SendEmailResult> {
  const env = getEnv();

  if (env.RESEND_API_KEY && env.RESEND_API_KEY !== "replace-me") {
    try {
      const resend = new Resend(env.RESEND_API_KEY);
      const { data, error } = await resend.emails.send({
        from: env.EMAIL_FROM,
        to: params.toEmail,
        replyTo: env.EMAIL_REPLY_TO,
        subject: params.subject,
        text: params.text,
      });
      if (error) {
        logProviderFailure("resend", error.name);
        return { delivered: false, reason: "provider_error" };
      }
      return {
        delivered: true,
        provider: "resend",
        messageId: data?.id ?? null,
      };
    } catch (err) {
      logProviderFailure("resend", err instanceof Error ? err.name : undefined);
      return { delivered: false, reason: "provider_error" };
    }
  }

  if (env.MAIL_SMTP_URL) {
    try {
      const transporter = nodemailer.createTransport({
        url: env.MAIL_SMTP_URL,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      });
      const info = await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: params.toEmail,
        replyTo: env.EMAIL_REPLY_TO,
        subject: params.subject,
        text: params.text,
      });
      return {
        delivered: true,
        provider: "smtp",
        messageId: info.messageId ?? null,
      };
    } catch (err) {
      logProviderFailure("smtp", err instanceof Error ? err.name : undefined);
      return { delivered: false, reason: "provider_error" };
    }
  }

  return { delivered: false, reason: "not_configured" };
}
