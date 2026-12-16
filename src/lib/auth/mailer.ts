import { sendTransactionalEmail } from "@/lib/email/send";

export interface SendMagicLinkParams {
  toEmail: string;
  networkName: string;
  signInUrl: string;
}

export async function sendMagicLinkEmail(
  params: SendMagicLinkParams
): Promise<{ provider: "resend" | "smtp" | "console"; messageId?: string }> {
  const subject = `Sign in to ${params.networkName}`;
  const text = [
    `Use this link to sign in to ${params.networkName}:`,
    "",
    params.signInUrl,
    "",
    "This link expires in 15 minutes and can only be used once.",
  ].join("\n");

  return sendTransactionalEmail({
    toEmail: params.toEmail,
    subject,
    text,
    redactLogDetails: true,
  });
}
