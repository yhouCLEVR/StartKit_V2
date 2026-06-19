// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  extractWatchedPaths,
  resolveAffectedDiagrams,
  matchesWatchedPath,
  isSourceTreeFile,
} from "../../.claude/hooks/diagram-watches";

describe("extractWatchedPaths", () => {
  it("extracts paths from backticks, tables, and prose", () => {
    const paths = extractWatchedPaths(
      [
        "The auth flow lives in `convex/auth.ts` and",
        "| route | src/routes/_app/dashboard.tsx |",
        "tests live at tests/convex/auth.test.ts.",
      ].join("\n"),
    );
    expect(paths.has("convex/auth.ts")).toBe(true);
    expect(paths.has("src/routes/_app/dashboard.tsx")).toBe(true);
    expect(paths.has("tests/convex/auth.test.ts")).toBe(true);
  });

  it("rejects URLs, relative paths, and generated files", () => {
    const paths = extractWatchedPaths(
      [
        "see https://example.com/src/foo.ts",
        "and ../convex/auth.ts",
        "and convex/_generated/api.d.ts",
        "and src/routeTree.gen.ts",
      ].join("\n"),
    );
    expect(paths.size).toBe(0);
  });

  it("normalizes trailing punctuation and slashes", () => {
    const paths = extractWatchedPaths("module (convex/email/), file convex/email/send.ts.");
    expect(paths.has("convex/email")).toBe(true);
    expect(paths.has("convex/email/send.ts")).toBe(true);
  });
});

describe("matchesWatchedPath / resolveAffectedDiagrams", () => {
  it("matches exact paths and directory prefixes", () => {
    expect(matchesWatchedPath("convex/email/send.ts", "convex/email/send.ts")).toBe(true);
    expect(matchesWatchedPath("convex/email/send.ts", "convex/email")).toBe(true);
    expect(matchesWatchedPath("convex/emailer/x.ts", "convex/email")).toBe(false);
  });

  it("resolves affected diagrams and reports unmatched files", () => {
    const watches = new Map<string, Set<string>>([
      ["email.md", new Set(["convex/email"])],
      ["auth.md", new Set(["convex/auth.ts"])],
      ["empty.md", new Set<string>()],
    ]);
    const { affected, unmatched } = resolveAffectedDiagrams(
      ["convex/email/send.ts", "src/lib/utils.ts"],
      watches,
    );
    expect(affected).toEqual(["email.md"]);
    expect(unmatched).toEqual(["src/lib/utils.ts"]);
  });
});

describe("isSourceTreeFile", () => {
  it("accepts watched roots and rejects others", () => {
    expect(isSourceTreeFile("convex/notes.ts")).toBe(true);
    expect(isSourceTreeFile("src/routes/index.tsx")).toBe(true);
    expect(isSourceTreeFile("package.json")).toBe(false);
    expect(isSourceTreeFile("README.md")).toBe(false);
  });
});
