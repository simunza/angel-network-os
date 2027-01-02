import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { db } from "@/db";
import {
  authAccounts,
  authUsers,
  authVerifications,
  sessions,
} from "@/db/schema";
import { getAuthSecret, getEnv } from "@/lib/env";
import { sendMagicLinkEmail } from "./mailer";
import { admitMember } from "./membership";
import { resolveLinkBaseUrl, resolvePublicNetwork } from "./tenant";

export const MAGIC_LINK_TTL_SECONDS = 15 * 60;
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Where the link in the email leads. Only the button on that page uses it up. */
export const CONFIRM_PATH = "/login/confirm";

function createAuth() {
  const { APP_URL } = getEnv();
  return betterAuth({
    appName: "Angel Network OS",
    baseURL: APP_URL,
    secret: getAuthSecret(),
    telemetry: { enabled: false },
    // Better Auth's messages and arguments can contain email addresses.
    logger: {
      log: (level) => console.error(`[auth] Better Auth reported: ${level}`),
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      transaction: true,
      schema: {
        user: authUsers,
        session: sessions,
        account: authAccounts,
        verification: authVerifications,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "angel-network",
      useSecureCookies: APP_URL.startsWith("https://"),
    },
    session: {
      fields: { userId: "authUserId" },
      additionalFields: {
        networkId: { type: "string", required: true, input: false },
      },
      expiresIn: SESSION_TTL_SECONDS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const network = await resolvePublicNetwork(
              ctx?.headers?.get("host")
            );
            if (!network) return false;
            const admitted = await admitMember(
              network.id,
              session.userId,
              ctx?.headers?.get("x-forwarded-for")
            );
            if (!admitted) return false;
            return {
              data: {
                ...session,
                networkId: network.id,
                // The audit log already records the address. Keep one copy.
                ipAddress: null,
                userAgent: null,
              },
            };
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_TTL_SECONDS,
        disableSignUp: true,
        storeToken: "hashed",
        sendMagicLink: async ({ email, token, metadata }, ctx) => {
          const host = ctx?.headers?.get("host");
          const network = await resolvePublicNetwork(host);
          if (!network) return;
          const url = new URL(
            CONFIRM_PATH,
            resolveLinkBaseUrl(APP_URL, network.slug, host)
          );
          url.searchParams.set("token", token);
          const next = metadata?.next;
          if (typeof next === "string" && next !== "/") {
            url.searchParams.set("next", next);
          }
          await sendMagicLinkEmail({
            toEmail: email,
            networkName: network.name,
            signInUrl: url.toString(),
          });
        },
      }),
      // Must be last: it copies Better Auth's cookies into Next.js.
      nextCookies(),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/**
 * Created on first use, so that `next build` doesn't need the secret.
 * There is no /api/auth route: only the code in src/lib/auth calls this.
 */
export function getAuth() {
  instance ??= createAuth();
  return instance;
}
