import {
  sendTransactionalEmail,
  type SendEmailResult,
} from "@/lib/email/send";

export interface SendMagicLinkParams {
  toEmail: string;
  networkName: string;
  signInUrl: string;
}

export async function sendMagicLinkEmail(
  params: SendMagicLinkParams
): Promise<SendEmailResult> {
  const subject = `Sign in to ${params.networkName}`;
  const text = [
    `Open this link and press "Sign in" to sign in to ${params.networkName}:`,
    "",
    params.signInUrl,
    "",
    "This link expires in 15 minutes and can only be used once.",
  ].join("\n");

  return sendTransactionalEmail({
    toEmail: params.toEmail,
    subject,
    text,
  });
}
