"use node";

import { action } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { r2 } from "./r2";

// ── R2 actions (Node.js runtime) ────────────────────────────────────
// Download URL generation requires the AWS SDK (Node.js only).

/** Get a presigned GET URL for downloading a file from R2 (owner only). */
export const generateDownloadUrl = action({
  args: {
    fileId: v.id("fileMetadata"),
  },
  returns: v.string(),
  // Explicit annotations break the `internal.*` → this file → `internal.*`
  // circular type inference (TS7022).
  handler: async (ctx, args): Promise<string> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.email) throw new Error("Authentication required");
    const storageKey: string | null = await ctx.runQuery(
      internal.storage.files.getOwnedStorageKey,
      { fileId: args.fileId, userEmail: identity.email }
    );
    if (!storageKey) throw new Error("File not found or not authorized");
    return await r2.getUrl(storageKey);
  },
});
