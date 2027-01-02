"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { clientIp } from "@/lib/auth/client-ip";
import { sanitizeNextPath } from "@/lib/auth/next-path";
import {
  magicLinkEmailLimiter,
  magicLinkIpLimiter,
} from "@/lib/auth/rate-limit";
import { getCurrentSession, revokeCurrentSession } from "@/lib/auth/session";
import { redeemSignInLink, sendSignInLink } from "@/lib/auth/sign-in";
import { t } from "@/lib/i18n";

export interface LoginActionState {
  status: "idle" | "sent" | "error";
  message: string;
}

const emailSchema = z.string().trim().toLowerCase().email();

export async function requestMagicLinkAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const rawEmail = String(formData.get("email") ?? "");
  const nextPath = sanitizeNextPath(
    typeof formData.get("next") === "string"
      ? (formData.get("next") as string)
      : null
  );

  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) {
    return {
      status: "error",
      message: t("auth.invalidEmail"),
    };
  }
  const email = parsedEmail.data;

  const requestHeaders = await headers();
  const ip = clientIp(requestHeaders.get("x-forwarded-for")) ?? "local";

  const ipCheck = magicLinkIpLimiter.check(`ip:${ip}`);
  const emailCheck = magicLinkEmailLimiter.check(`email:${email}`);
  if (!ipCheck.allowed || !emailCheck.allowed) {
    return {
      status: "error",
      message: t("auth.rateLimited"),
    };
  }

  // After the response, so its timing doesn't show whether the address is known.
  after(async () => {
    try {
      await sendSignInLink(email, nextPath, new Headers(requestHeaders));
    } catch (err) {
      console.error(
        `[auth] sign-in link failed: ${err instanceof Error ? err.name : "Error"}`
      );
    }
  });

  return {
    status: "sent",
    message: t("auth.genericSent"),
  };
}

export async function confirmSignInAction(formData: FormData): Promise<void> {
  const token = z.string().min(1).max(200).safeParse(formData.get("token"));
  const next = formData.get("next");
  // A double press uses the link twice. The second one finds the new session.
  const signedIn =
    (token.success &&
      (await redeemSignInLink(token.data, new Headers(await headers())))) ||
    (await getCurrentSession()) !== null;
  redirect(
    signedIn
      ? sanitizeNextPath(typeof next === "string" ? next : null)
      : "/login?error=invalid"
  );
}

export async function signOutAction(): Promise<void> {
  await revokeCurrentSession();
  redirect("/login");
}
