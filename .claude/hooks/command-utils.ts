// Shared command-string helpers for the TypeScript hooks.
// Mirrors lib.sh's is_git_commit_command for the bun-based hooks.

/**
 * True if any sequence segment of the command is a `git commit`.
 * Segments split on `&&`, `||`, and `;` so chained forms like
 * `git add -A && git commit -m "..."` are caught — a plain
 * startsWith("git commit") misses them and silently skips the check.
 * Pipe stages are not split: `git commit` never meaningfully follows a pipe.
 * Tolerates a leading subshell paren and git global flags (`git -C dir commit`).
 */
export function isGitCommitCommand(command: string): boolean {
  // Global flags before the subcommand: `-C <dir>` / `-c <k=v>` take a
  // separate argument; other flags are single tokens.
  const gitCommit = /^\s*\(?\s*git\s+(-[Cc]\s+\S+\s+|-\S+\s+)*commit(\s|$)/;
  return command.split(/&&|\|\||;/).some((seg) => gitCommit.test(seg));
}
