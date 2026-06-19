// @vitest-environment node
import { describe, it, expect } from "vitest";
import { spawnSync } from "child_process";
import { join } from "path";
import { isGitCommitCommand } from "../../.claude/hooks/command-utils";
import { HOOKS_DIR } from "./helpers";

/** Run lib.sh's is_git_commit_command; returns true if it matched. */
function shellMatches(command: string): boolean {
  const result = spawnSync(
    "bash",
    ["-c", `. "${join(HOOKS_DIR, "lib.sh")}"; is_git_commit_command "$1"`, "_", command],
    { encoding: "utf-8", timeout: 10_000 },
  );
  return result.status === 0;
}

const MATCHING = [
  "git commit",
  'git commit -m "fix"',
  'git add -A && git commit -m "fix"',
  'git add . ; git commit -m "fix"',
  'bun run test && git add -A && git commit -m "fix"',
  'git -C . commit -m "fix"',
];

const NON_MATCHING = [
  "git status",
  "git commit-tree abc123",
  "git log --grep commit",
  'echo "git commit"', // not a leading command
  "bun run build",
];

describe("isGitCommitCommand (TypeScript — used by check-diagrams)", () => {
  it.each(MATCHING)("matches: %s", (cmd) => {
    expect(isGitCommitCommand(cmd)).toBe(true);
  });

  it.each(NON_MATCHING)("does not match: %s", (cmd) => {
    expect(isGitCommitCommand(cmd)).toBe(false);
  });
});

describe("is_git_commit_command (lib.sh — used by the shell pre-commit hooks)", () => {
  it.each(MATCHING)("matches: %s", (cmd) => {
    expect(shellMatches(cmd)).toBe(true);
  });

  it.each(NON_MATCHING)("does not match: %s", (cmd) => {
    expect(shellMatches(cmd)).toBe(false);
  });
});
