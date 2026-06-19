// @vitest-environment node
import { describe, it, expect } from "vitest";
import { buildUpdaterPrompt } from "../../.claude/hooks/stop-hook";

const base = {
  changedFiles: ["convex/email/send.ts"],
  affectedDiagrams: [] as string[],
  unmatchedInWatched: [] as string[],
  updateArchTree: false,
  structural: { hasChange: false, added: [], deleted: [], renamed: [] },
  allDiagramNames: ["functions.md", "schema.md"],
  zeroWatchDiagrams: [] as string[],
  diagramDir: "memory/ai/diagrams",
  diagramDirAbs: "/nonexistent/diagrams",
};

describe("buildUpdaterPrompt", () => {
  it("names the affected diagrams and preserves watch references", () => {
    const prompt = buildUpdaterPrompt({
      ...base,
      affectedDiagrams: ["functions.md"],
    });
    expect(prompt).toContain("functions.md");
    expect(prompt).toContain("Preserve existing file-path references");
    expect(prompt).toContain("Do NOT commit");
  });

  it("instructs content replacement, not deletion, for obsolete zero-watch diagrams", () => {
    // The updater runs with --allowedTools Read,Glob,Grep,Edit,Write — it
    // cannot delete files, so the prompt must not ask it to.
    const prompt = buildUpdaterPrompt({
      ...base,
      affectedDiagrams: ["functions.md"],
      zeroWatchDiagrams: ["orphan.md"],
    });
    expect(prompt).toContain("orphan.md");
    expect(prompt).toContain("OBSOLETE");
    expect(prompt).not.toContain("delete the diagram file");
  });

  it("includes the architecture-tree segment only when structural changes exist", () => {
    const without = buildUpdaterPrompt({ ...base, affectedDiagrams: ["schema.md"] });
    expect(without).not.toContain("## Architecture");

    const withTree = buildUpdaterPrompt({
      ...base,
      updateArchTree: true,
      structural: {
        hasChange: true,
        added: ["convex/billing.ts"],
        deleted: [],
        renamed: [],
      },
    });
    expect(withTree).toContain("## Architecture");
    expect(withTree).toContain("convex/billing.ts");
  });
});
