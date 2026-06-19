// eslint-disable-next-line no-restricted-imports -- getCurrentUser needs soft-fail for unauthenticated
import { query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { roleValidator } from "./schema";
import { getCurrentUser as getAuthUser } from "./authHelpers";
import { userMutation, adminMutation, adminQuery } from "./functions";

const userValidator = v.object({
  _id: v.id("users"),
  _creationTime: v.number(),
  name: v.optional(v.string()),
  email: v.optional(v.string()),
  emailVerificationTime: v.optional(v.number()),
  image: v.optional(v.string()),
  avatarUrl: v.optional(v.string()),
  roles: v.optional(v.array(roleValidator)),
  createdAt: v.optional(v.number()),
  updatedAt: v.optional(v.number()),
  isAnonymous: v.optional(v.boolean()),
});

/** Get the current user (returns null if not signed in). */
export const getCurrentUser = query({
  args: {},
  returns: v.union(userValidator, v.null()),
  handler: async (ctx) => {
    try {
      return await getAuthUser(ctx);
    } catch {
      return null;
    }
  },
});

/**
 * Provision an app user record for the current Better Auth session.
 * Better Auth manages users in its component tables; this creates the
 * corresponding record in the app's users table on first authenticated access.
 */
// eslint-disable-next-line no-restricted-imports -- needs raw mutation for bootstrap
import { mutation } from "./_generated/server";

export const provisionUser = mutation({
  args: {},
  returns: v.union(userValidator, v.null()),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || !identity.email) return null;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", identity.email!))
      .unique();

    if (existing) return existing;

    const userId = await ctx.db.insert("users", {
      email: identity.email,
      name: identity.name ?? identity.email.split("@")[0],
      roles: ["user"],
      createdAt: Date.now(),
    });
    return await ctx.db.get(userId);
  },
});

/** Update the current user's profile. */
export const updateProfile = userMutation({
  args: {
    name: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const updates: Record<string, unknown> = { updatedAt: Date.now() };

    if (args.name !== undefined) updates.name = args.name;

    await ctx.db.patch(ctx.user._id, updates);
  },
});

/**
 * Bootstrap the first admin. Internal — not callable from clients.
 * Run from the CLI: `bunx convex run users:promoteToAdmin '{"email":"you@example.com"}'`
 */
export const promoteToAdmin = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();
    if (!user) throw new Error(`No user found with email ${args.email} — sign up first`);
    const roles = user.roles ?? ["user"];
    if (!roles.includes("admin")) roles.push("admin");
    await ctx.db.patch(user._id, { roles, updatedAt: Date.now() });
  },
});

/** Admin-only: change a user's roles. */
export const updateUserRoles = adminMutation({
  args: {
    userId: v.id("users"),
    roles: v.array(roleValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, {
      roles: args.roles,
      updatedAt: Date.now(),
    });
  },
});

/** Admin-only: update another user's profile. */
export const adminUpdateUser = adminMutation({
  args: {
    userId: v.id("users"),
    name: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const updates: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.name !== undefined) updates.name = args.name;
    await ctx.db.patch(args.userId, updates);
  },
});

/** List all users (admin only). */
export const getAllUsers = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      name: v.optional(v.string()),
      email: v.optional(v.string()),
      roles: v.optional(v.array(roleValidator)),
    })
  ),
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      _creationTime: u._creationTime,
      name: u.name,
      email: u.email,
      roles: u.roles,
    }));
  },
});
