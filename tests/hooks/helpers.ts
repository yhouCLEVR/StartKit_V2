import { spawnSync } from "child_process";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

export const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const HOOKS_DIR = join(PROJECT_ROOT, ".claude", "hooks");

export interface HookResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run a shell hook script with the given hook-input JSON on stdin. */
export function runShellHook(script: string, input: unknown): HookResult {
  const result = spawnSync("bash", [join(HOOKS_DIR, script)], {
    input: JSON.stringify(input),
    encoding: "utf-8",
    cwd: PROJECT_ROOT,
    timeout: 15_000,
  });
  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

/** Run a bun-based TS hook script with the given hook-input JSON on stdin. */
export function runBunHook(script: string, input: unknown): HookResult {
  const result = spawnSync("bun", [join(HOOKS_DIR, script)], {
    input: JSON.stringify(input),
    encoding: "utf-8",
    cwd: PROJECT_ROOT,
    timeout: 15_000,
  });
  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

/** Hook input for a PreToolUse/Bash invocation. */
export function bashInput(command: string) {
  return { tool_input: { command } };
}

/** Hook input for a PostToolUse Write/Edit invocation. */
export function fileInput(filePath: string) {
  return { tool_input: { file_path: filePath } };
}
