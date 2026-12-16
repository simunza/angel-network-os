import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getEnv } from "@/lib/env";

export interface SendEmailParams {
  toEmail: string;
  subject: string;
  text: string;
  redactLogDetails?: boolean;
}

export interface SendEmailResult {
  provider: "resend" | "smtp" | "console";
  messageId?: string;
}

export async function sendTransactionalEmail(
  params: SendEmailParams
): Promise<SendEmailResult> {
  const env = getEnv();

  if (env.RESEND_API_KEY && env.RESEND_API_KEY !== "replace-me") {
    const resend = new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: params.toEmail,
      replyTo: env.EMAIL_REPLY_TO,
      subject: params.subject,
      text: params.text,
    });
    if (error) {
      throw new Error(`Resend failed: ${error.message}`);
    }
    return { provider: "resend", messageId: data?.id };
  }

  if (env.MAIL_SMTP_URL) {
    try {
      const transporter = nodemailer.createTransport(env.MAIL_SMTP_URL);
      const info = await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: params.toEmail,
        replyTo: env.EMAIL_REPLY_TO,
        subject: params.subject,
        text: params.text,
      });
      return { provider: "smtp", messageId: info.messageId };
    } catch (err) {
      if (env.NODE_ENV === "production") {
        throw err;
      }
    }
  }

  if (env.NODE_ENV !== "production") {
    const detail = params.redactLogDetails ? "(redacted)" : params.subject;
    console.info(`[dev-mailer] Email prepared for ${params.toEmail}: ${detail}`);
  }
  return { provider: "console" };
}
