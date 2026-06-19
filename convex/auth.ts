import { betterAuth } from "better-auth/minimal";
import { createClient } from "@convex-dev/better-auth";
import { convex, crossDomain } from "@convex-dev/better-auth/plugins";
import { requireRunMutationCtx } from "@convex-dev/better-auth/utils";
import { v } from "convex/values";
import authConfig from "./auth.config";
import { components, internal } from "./_generated/api";
// eslint-disable-next-line no-restricted-imports -- getAuthMethods is intentionally public (signin page is unauthenticated)
import { query } from "./_generated/server";
import { adminQuery } from "./functions";
import { isEmailDomainAllowed } from "./authHelpers";
import type { GenericCtx } from "@convex-dev/better-auth";
import type { DataModel } from "./_generated/dataModel";

// Explicit type alias — breaks the `authComponent ↔ authTriggers.ts` import
// cycle for TypeScript inference. authTriggers.ts imports `authComponent`
// from this file (to call .triggersApi()), and we reference
// `internal.authTriggers.onCreate` below; without an explicit type, tsc
// reports "implicitly has type 'any' because it does not have a type
// annotation and is referenced directly or indirectly in its own initializer".
type AuthComponent = ReturnType<typeof createClient<DataModel>>;

// Two-table user model:
//   • betterAuth.user  — owned by the @convex-dev/better-auth component, the
//     source of truth for credentials/sessions.
//   • app users table  — defined in convex/schema.ts, carries app-level state
//     (roles, optional avatarUrl/profile, links to notes/files/etc.).
// The trigger below keeps them in sync at sign-up time so the app side never
// sees an authenticated identity without a corresponding row. Without it,
// queries calling getCurrentUser() (in authHelpers.ts) throw NotFoundError on
// the very first request after sign-up, because queries can't auto-insert.
export const authComponent: AuthComponent = createClient<DataModel>(components.betterAuth, {
  triggers: {
    user: {
      onCreate: async (ctx, doc) => {
        // Idempotent: skip if a row already exists for this email (e.g. an
        // earlier MutationCtx call to getCurrentUser self-healed first).
        const existing = await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", doc.email))
          .unique();
        if (existing) return;
        const now = Date.now();
        await ctx.db.insert("users", {
          email: doc.email,
          name: doc.name ?? doc.email.split("@")[0],
          roles: ["user"],
          createdAt: now,
          updatedAt: now,
        });
      },
    },
  },
  authFunctions: {
    onCreate: internal.authTriggers.onCreate,
  },
});

// ── Login method configuration ──────────────────────────────────────
// Login methods are pure configuration: a provider is registered iff its
// env vars are set, and the UI renders from getAuthMethods below — nothing
// is hardcoded client-side. Registering a provider without credentials
// would also make Better Auth log a warning on every auth call.
//
// Env is read inside the function (not at module scope) so dashboard env
// changes apply on the next call and tests can stub process.env.

type SocialProviderConfig = {
  clientId: string;
  clientSecret: string;
  tenantId?: string;
};

const buildAuthMethods = () => {
  const socialProviders: Record<string, SocialProviderConfig> = {};
  if (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET) {
    socialProviders.github = {
      clientId: process.env.AUTH_GITHUB_ID,
      clientSecret: process.env.AUTH_GITHUB_SECRET,
    };
  }
  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
    socialProviders.google = {
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    };
  }
  if (process.env.AUTH_MICROSOFT_ID && process.env.AUTH_MICROSOFT_SECRET) {
    socialProviders.microsoft = {
      clientId: process.env.AUTH_MICROSOFT_ID,
      clientSecret: process.env.AUTH_MICROSOFT_SECRET,
      // A tenant GUID locks login to that Entra directory
      // (login.microsoftonline.com/{tenant}); "common" accepts any
      // Microsoft account. Pair a GUID with a single-tenant Azure app
      // registration for org-only access.
      // `||` not `??`: an empty-string env var (e.g. a provisioner writing
      // AUTH_MICROSOFT_TENANT_ID="") must also fall back to "common", or the
      // authority URL becomes login.microsoftonline.com// and login breaks.
      tenantId: process.env.AUTH_MICROSOFT_TENANT_ID || "common",
    };
  }

  // Optional belt-and-suspenders: reject signups (all methods) whose email
  // domain isn't in the allowlist — insurance against e.g. an Azure app
  // registration accidentally flipped to multi-tenant.
  const allowedDomains = (process.env.AUTH_ALLOWED_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  return {
    emailPassword: process.env.AUTH_EMAIL_PASSWORD !== "false",
    socialProviders,
    allowedDomains: allowedDomains.length > 0 ? allowedDomains : null,
  };
};

/** Which login methods are active — public: the signin page renders from this. */
export const getAuthMethods = query({
  args: {},
  returns: v.object({
    emailPassword: v.boolean(),
    providers: v.array(v.string()),
  }),
  handler: async () => {
    const methods = buildAuthMethods();
    return {
      emailPassword: methods.emailPassword,
      providers: Object.keys(methods.socialProviders),
    };
  },
});

/** Auth config details for the admin status card. Never exposes secrets. */
export const getAuthConfig = adminQuery({
  args: {},
  returns: v.object({
    emailPassword: v.boolean(),
    providers: v.array(v.string()),
    microsoftTenantLocked: v.boolean(),
    allowedDomains: v.union(v.array(v.string()), v.null()),
  }),
  handler: async () => {
    const methods = buildAuthMethods();
    const microsoft = methods.socialProviders.microsoft;
    return {
      emailPassword: methods.emailPassword,
      providers: Object.keys(methods.socialProviders),
      microsoftTenantLocked: !!microsoft && microsoft.tenantId !== "common",
      allowedDomains: methods.allowedDomains,
    };
  },
});

// Auth-flow emails (verification, password reset) go through the app's
// existing email pipeline: createEmailLog inserts a queued log and schedules
// processEmail, which renders the builtin template and sends via the
// configured provider (Resend/SMTP). These callbacks fire while better-auth
// handles its HTTP routes — a Convex HTTP action — so a runMutation-capable
// ctx is available; requireRunMutationCtx narrows the GenericCtx union.
const sendAuthEmail = async (
  ctx: GenericCtx<DataModel>,
  to: string,
  template: "email-verification" | "password-reset",
  templateData: Record<string, string>
) => {
  await requireRunMutationCtx(ctx).runMutation(
    internal.email.logs.createEmailLog,
    { to, template, templateData: JSON.stringify(templateData) }
  );
};

// Opt-in: requires a working email provider (RESEND_API_KEY or SMTP_*),
// otherwise signups get permanently locked out of signin.
const requireEmailVerification =
  process.env.REQUIRE_EMAIL_VERIFICATION === "true";

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const methods = buildAuthMethods();
  const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";
  return betterAuth({
    baseURL: siteUrl,
    // better-auth 1.6 added origin checks on email signin and password
    // reset. The app origin must be explicitly trusted because requests
    // arrive cross-domain (app domain → *.convex.site via the proxy).
    trustedOrigins: [siteUrl],
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: methods.emailPassword,
      requireEmailVerification,
      sendResetPassword: async ({ user, url }) => {
        await sendAuthEmail(ctx, user.email, "password-reset", {
          name: user.name ?? user.email,
          resetUrl: url,
          expiresIn: "1 hour",
        });
      },
    },
    emailVerification: {
      sendOnSignUp: requireEmailVerification,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendAuthEmail(ctx, user.email, "email-verification", {
          name: user.name ?? user.email,
          verificationUrl: url,
        });
      },
    },
    // better-auth rate limiting, active on production deployments (better-auth
    // enables it when NODE_ENV is production, which Convex sets on prod
    // deployments). Memory storage is useless in Convex — function instances
    // don't share memory — so use the component's rateLimit table.
    rateLimit: {
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 300, max: 3 },
        "/send-verification-email": { window: 300, max: 3 },
      },
    },
    socialProviders: methods.socialProviders,
    databaseHooks: {
      user: {
        create: {
          // Returning false makes better-auth refuse to create the user.
          before: async (user) => {
            if (!isEmailDomainAllowed(user.email, methods.allowedDomains)) {
              console.warn(
                `Signup rejected: ${user.email} is outside AUTH_ALLOWED_EMAIL_DOMAINS`
              );
              return false;
            }
          },
        },
      },
    },
    // crossDomain MUST come before convex(). The app runs on SITE_URL
    // (e.g. https://{name}.{domain}) while Better Auth itself runs inside
    // Convex on https://{slug}.convex.site. Without this plugin Convex sets
    // its session cookie scoped to .convex.site, the browser never sends
    // it back to the app domain on subsequent /api/auth/get-session calls,
    // so Better Auth's session lookup returns null — and the convex plugin's
    // get-session hook then clears the JWT cookie too. Net effect: signin
    // looks like it succeeds but the very next page redirects back to
    // /signin (the "reloads once or twice" symptom). The cross-domain
    // plugin bridges by emitting a `set-better-auth-cookie` header that the
    // client SDK mirrors into localStorage and re-sends as a cookie.
    plugins: [
      crossDomain({ siteUrl }),
      convex({ authConfig }),
    ],
  });
};
