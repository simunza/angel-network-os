import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getEnv } from "@/lib/env";

export interface SendMagicLinkParams {
  toEmail: string;
  networkName: string;
  signInUrl: string;
}

export async function sendMagicLinkEmail(
  params: SendMagicLinkParams
): Promise<{ provider: "resend" | "smtp" | "console"; messageId?: string }> {
  const env = getEnv();
  const subject = `Sign in to ${params.networkName}`;
  const text = [
    `Use this link to sign in to ${params.networkName}:`,
    "",
    params.signInUrl,
    "",
    "This link expires in 15 minutes and can only be used once.",
  ].join("\n");

  if (env.RESEND_API_KEY && env.RESEND_API_KEY !== "replace-me") {
    const resend = new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: params.toEmail,
      replyTo: env.EMAIL_REPLY_TO,
      subject,
      text,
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
        subject,
        text,
      });
      return { provider: "smtp", messageId: info.messageId };
    } catch (err) {
      if (env.NODE_ENV === "production") {
        throw err;
      }
    }
  }

  if (env.NODE_ENV !== "production") {
    console.info(
      `[dev-mailer] Magic link prepared for ${params.toEmail} (network="${params.networkName}"): ${params.signInUrl}`
    );
  }
  return { provider: "console" };
}
