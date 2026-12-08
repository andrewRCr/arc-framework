/** Read-budget measurement against a real index: the audit measures the tree a check run supplies, not the disk. */

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { measureIndexedSizes } from "../../src/scripts/audit-read-budget.js";

describe("indexed measurement", () => {
  const rules = ".arc/system/rules/DEV-RULES.ARC.md";
  const small = ".arc/system/workflows/arc/small.md";
  const large = ".arc/system/workflows/arc/large.md";

  function gitEnvironment(indexFile?: string): NodeJS.ProcessEnv {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
    return indexFile === undefined ? env : { ...env, GIT_INDEX_FILE: indexFile };
  }

  it("measures what the supplied index holds, never untracked or unstaged disk content", () => {
    const root = mkdtempSync(join(tmpdir(), "audit-read-budget-"));
    try {
      const git = (args: string[], env = gitEnvironment()): string =>
        execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
      const write = (path: string, bytes: number): void => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), "x".repeat(bytes));
      };
      git(["init", "-q"]);
      write(rules, 100);
      write(small, 50);
      write(".arc/system/workflows/README.md", 10);
      git(["add", "-A"]);
      write(rules, 5000);
      write(large, 2000);

      expect(measureIndexedSizes(root, gitEnvironment())).toEqual(new Map([[rules, 100], [small, 50]]));

      const checked = join(root, ".git", "checked-index");
      copyFileSync(join(root, ".git", "index"), checked);
      git(["add", "-A"], gitEnvironment(checked));
      expect(measureIndexedSizes(root, gitEnvironment(checked))).toEqual(new Map([[rules, 5000], [small, 50], [large, 2000]]));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
