import { internal } from "../_generated/api";
import { v } from "convex/values";
import { emailTemplateValidator } from "../schema";
import { adminMutation } from "../functions";

// ── Admin-facing mutations ──────────────────────────────────────────
// sendEmail is admin-only: a userMutation here would let any signed-in
// account relay arbitrary mail through your provider. App-triggered mail
// (welcome, password reset, …) should go through internal mutations or
// scheduler calls instead of this endpoint.

// Pragmatic format check — provider does the authoritative validation.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Send an email (admin only). Creates a log and schedules delivery. */
export const sendEmail = adminMutation({
  args: {
    to: v.string(),
    template: emailTemplateValidator,
    templateData: v.string(),
    customTemplateId: v.optional(v.id("emailTemplates")),
  },
  returns: v.id("emailLogs"),
  handler: async (ctx, args) => {
    if (!EMAIL_RE.test(args.to)) {
      throw new Error("Invalid recipient email address");
    }
    const logId = await ctx.db.insert("emailLogs", {
      to: args.to,
      subject: "", // Will be set by the action after rendering
      template: args.template,
      templateData: args.templateData,
      status: "queued",
      sentBy: ctx.user._id,
      customTemplateId: args.customTemplateId,
      createdAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.email.actions.processEmail, {
      logId,
    });

    return logId;
  },
});

/** Resend a failed email (admin only). Creates a new log from the old one. */
export const resendEmail = adminMutation({
  args: { logId: v.id("emailLogs") },
  returns: v.id("emailLogs"),
  handler: async (ctx, args) => {
    const oldLog = await ctx.db.get(args.logId);
    if (!oldLog) throw new Error("Email log not found");

    const newLogId = await ctx.db.insert("emailLogs", {
      to: oldLog.to,
      subject: "",
      template: oldLog.template,
      templateData: oldLog.templateData,
      status: "queued",
      sentBy: ctx.user._id,
      customTemplateId: oldLog.customTemplateId,
      createdAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.email.actions.processEmail, {
      logId: newLogId,
    });

    return newLogId;
  },
});
