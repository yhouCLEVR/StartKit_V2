// @vitest-environment node
import { describe, it, expect } from "vitest";
import { runShellHook, bashInput } from "./helpers";

function run(command: string) {
  return runShellHook("block-commands.sh", bashInput(command));
}

describe("block-commands.sh — tool-substitution blocks", () => {
  it("blocks cat/head/tail as a leading command", () => {
    expect(run("cat foo.ts").code).toBe(2);
    expect(run("head -20 foo.ts").code).toBe(2);
    expect(run("tail -f log.txt").code).toBe(2);
  });

  it("blocks cat in a LATER sequence segment (cd x && cat y)", () => {
    expect(run("cd src && cat foo.ts").code).toBe(2);
    expect(run("true; grep -r secret .").code).toBe(2);
    expect(run("cd src || ls -la").code).toBe(2);
  });

  it("allows head/tail as a pipe stage (output truncation)", () => {
    expect(run("git log --oneline | head -5").code).toBe(0);
    expect(run("bun run test 2>&1 | tail -8").code).toBe(0);
  });

  it("blocks grep/rg/find/ls as leading commands", () => {
    expect(run("grep -r foo src/").code).toBe(2);
    expect(run("rg pattern").code).toBe(2);
    expect(run("find . -name '*.ts'").code).toBe(2);
    expect(run("ls -la").code).toBe(2);
  });

  it("blocks npm/yarn/npx anywhere", () => {
    expect(run("npm install").code).toBe(2);
    expect(run("cd x && yarn add foo").code).toBe(2);
    expect(run("npx convex dev").code).toBe(2);
  });

  it("allows bun/bunx", () => {
    expect(run("bun install").code).toBe(0);
    expect(run("bunx convex dev").code).toBe(0);
  });
});

describe("block-commands.sh — safety bypasses", () => {
  it("blocks --no-verify and the -n shorthand on git commit", () => {
    expect(run('git commit --no-verify -m "x"').code).toBe(2);
    expect(run('git commit -n -m "x"').code).toBe(2);
  });

  it("does NOT false-positive on -n inside a quoted commit message", () => {
    expect(run('git commit -m "use -n flags carefully"').code).toBe(0);
  });

  it("does NOT false-positive on --amend or -am", () => {
    expect(run('git commit --amend -m "x"').code).toBe(0);
    expect(run('git commit -am "x"').code).toBe(0);
  });
});

describe("block-commands.sh — destructive operations", () => {
  it("blocks rm with recursive+force in any flag order", () => {
    expect(run("rm -rf dist").code).toBe(2);
    expect(run("rm -fr dist").code).toBe(2);
    expect(run("rm -r -f dist").code).toBe(2);
    expect(run("rm --recursive --force dist").code).toBe(2);
  });

  it("allows plain rm and rm -rf inside a quoted string", () => {
    expect(run("rm dist/foo.js").code).toBe(0);
    expect(run('git log --grep "rm -rf cleanup"').code).toBe(0);
  });

  it("blocks git reset --hard / push --force / clean -f", () => {
    expect(run("git reset --hard HEAD~1").code).toBe(2);
    expect(run("git push --force origin main").code).toBe(2);
    expect(run("git push origin main -f").code).toBe(2);
    expect(run("git clean -fd").code).toBe(2);
  });

  it("allows --force-with-lease", () => {
    expect(run("git push --force-with-lease origin main").code).toBe(0);
  });

  it("blocks working-tree discards: checkout -- / checkout . / restore", () => {
    expect(run("git checkout -- .").code).toBe(2);
    expect(run("git checkout -- src/foo.ts").code).toBe(2);
    expect(run("git checkout .").code).toBe(2);
    expect(run("git restore src/").code).toBe(2);
  });

  it("allows git restore --staged and branch checkout", () => {
    expect(run("git restore --staged foo.ts").code).toBe(0);
    expect(run("git checkout feature-branch").code).toBe(0);
  });

  it("blocks git branch -D and stash drop/clear", () => {
    expect(run("git branch -D old-branch").code).toBe(2);
    expect(run("git stash drop").code).toBe(2);
    expect(run("git stash clear").code).toBe(2);
  });

  it("allows git stash / stash pop", () => {
    expect(run("git stash").code).toBe(0);
    expect(run("git stash pop").code).toBe(0);
  });
});

describe("block-commands.sh — generated-file write protection (Bash escape hatch)", () => {
  it("blocks shell writes into convex/_generated and routeTree.gen", () => {
    expect(run("echo x > convex/_generated/api.d.ts").code).toBe(2);
    expect(run("echo x >> src/routeTree.gen.ts").code).toBe(2);
    expect(run("cp /tmp/api.d.ts convex/_generated/api.d.ts").code).toBe(2);
  });

  it("allows ordinary redirection elsewhere", () => {
    expect(run("echo x > /tmp/scratch.txt").code).toBe(0);
  });
});
