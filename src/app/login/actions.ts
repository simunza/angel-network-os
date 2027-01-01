"use server";

import { and, eq, ne } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { users, verificationTokens } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { sendMagicLinkEmail } from "@/lib/auth/mailer";
import {
  magicLinkEmailLimiter,
  magicLinkIpLimiter,
} from "@/lib/auth/rate-limit";
import { resolveLinkBaseUrl, resolvePublicNetwork } from "@/lib/auth/tenant";
import {
  MAGIC_LINK_TTL_MS,
  generateOpaqueToken,
  hashToken,
  sanitizeNextPath,
} from "@/lib/auth/tokens";
import { getEnv } from "@/lib/env";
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
  const hostHeader = requestHeaders.get("host");
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

  const ipCheck = magicLinkIpLimiter.check(`ip:${ip}`);
  const emailCheck = magicLinkEmailLimiter.check(`email:${email}`);
  if (!ipCheck.allowed || !emailCheck.allowed) {
    return {
      status: "error",
      message: t("auth.rateLimited"),
    };
  }

  const network = await resolvePublicNetwork(hostHeader);
  if (!network) {
    return {
      status: "sent",
      message: t("auth.genericSent"),
    };
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
    })
    .from(users)
    .where(
      and(
        eq(users.networkId, network.id),
        eq(users.email, email),
        ne(users.status, "disabled")
      )
    )
    .limit(1);

  if (user) {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS);

    await db.insert(verificationTokens).values({
      networkId: network.id,
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    const { APP_URL } = getEnv();
    const baseUrl = resolveLinkBaseUrl(APP_URL, network.slug, hostHeader);
    const verifyUrl = new URL("/api/auth/verify", baseUrl);
    verifyUrl.searchParams.set("token", rawToken);
    if (nextPath !== "/") {
      verifyUrl.searchParams.set("next", nextPath);
    }

    await sendMagicLinkEmail({
      toEmail: user.email,
      networkName: network.name,
      signInUrl: verifyUrl.toString(),
    });

    await writeAuditLog(db, {
      networkId: network.id,
      actorId: user.id,
      action: "auth.magic_link_requested",
      entityType: "user",
      entityId: user.id,
      metadata: {},
      ipAddress: ip === "local" ? null : ip,
    });
  }

  return {
    status: "sent",
    message: t("auth.genericSent"),
  };
}
