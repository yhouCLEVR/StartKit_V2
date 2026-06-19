// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { runBunHook, fileInput } from "./helpers";

// Fixture files live under a fake convex/ dir — the linters only act on
// paths containing a convex/ segment.
let root: string;
let convexDir: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "hook-lint-"));
  convexDir = join(root, "convex");
  mkdirSync(convexDir);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function fixture(name: string, content: string): string {
  const p = join(convexDir, name);
  writeFileSync(p, content);
  return p;
}

describe("convex-query-lint.ts", () => {
  it("blocks (exit 2) on .filter() without .withIndex()", () => {
    const p = fixture(
      "scan.ts",
      `export const bad = query({
  handler: async (ctx) => {
    return await ctx.db.query("notes")
      .filter((q) => q.eq(q.field("userId"), "x"))
      .collect();
  },
});\n`,
    );
    const r = runBunHook("convex-query-lint.ts", fileInput(p));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("FULL-TABLE-SCAN");
  });

  it("is advisory only (exit 0 + additionalContext) for unbounded .collect()", () => {
    const p = fixture(
      "collect.ts",
      `export const list = query({
  handler: async (ctx) => {
    return await ctx.db.query("notes")
      .withIndex("by_user", (q) => q.eq("userId", "x"))
      .collect();
  },
});\n`,
    );
    const r = runBunHook("convex-query-lint.ts", fileInput(p));
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("additionalContext");
    expect(r.stdout).toContain("UNBOUNDED-COLLECT");
  });

  it("passes a clean indexed + paginated query", () => {
    const p = fixture(
      "clean.ts",
      `export const list = query({
  handler: async (ctx, args) => {
    return await ctx.db.query("notes")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .paginate(args.paginationOpts);
  },
});\n`,
    );
    const r = runBunHook("convex-query-lint.ts", fileInput(p));
    expect(r.code).toBe(0);
    expect(r.stdout).toBe("");
  });

  it("is not confused by parens/semicolons inside string literals", () => {
    // The "((" and ";" inside strings used to corrupt paren balancing and
    // statement-end detection, truncating or over-extending the chain.
    const p = fixture(
      "strings.ts",
      `export const tricky = query({
  handler: async (ctx) => {
    return await ctx.db.query("notes")
      .withIndex("by_tag", (q) => q.eq("tag", "weird((;"))
      .paginate({ numItems: 10, cursor: null });
  },
});\n`,
    );
    const r = runBunHook("convex-query-lint.ts", fileInput(p));
    expect(r.code).toBe(0);
    expect(r.stdout).toBe("");
  });

  it("flags q.eq inside .filter() after .withIndex() as inefficient", () => {
    const p = fixture(
      "ineff.ts",
      `export const bad = query({
  handler: async (ctx) => {
    return await ctx.db.query("notes")
      .withIndex("by_user", (q) => q.eq("userId", "x"))
      .filter((q) => q.eq(q.field("status"), "open"))
      .paginate({ numItems: 10, cursor: null });
  },
});\n`,
    );
    const r = runBunHook("convex-query-lint.ts", fileInput(p));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("INEFFICIENT-FILTER");
  });
});

describe("convex-node-lint.ts", () => {
  it("blocks (exit 2) query/mutation exports in a 'use node' file", () => {
    const p = fixture(
      "nodeBad.ts",
      `"use node";
import { query } from "./_generated/server";
export const broken = query({ handler: async () => null });\n`,
    );
    const r = runBunHook("convex-node-lint.ts", fileInput(p));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("CONVEX NODE LINT");
  });

  it("allows actions in a 'use node' file", () => {
    const p = fixture(
      "nodeOk.ts",
      `"use node";
import { action } from "./_generated/server";
export const fine = action({ handler: async () => null });\n`,
    );
    const r = runBunHook("convex-node-lint.ts", fileInput(p));
    expect(r.code).toBe(0);
  });

  it("ignores files without the 'use node' directive", () => {
    const p = fixture(
      "plain.ts",
      `import { query } from "./_generated/server";
export const ok = query({ handler: async () => null });\n`,
    );
    const r = runBunHook("convex-node-lint.ts", fileInput(p));
    expect(r.code).toBe(0);
  });
});
