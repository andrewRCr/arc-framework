/**
 * Regression coverage for hook-internal shell-script invocation.
 *
 * Fresh clones may preserve tracked hook files without executable bits. The
 * pre-commit hook must invoke nested shell scripts through `bash` so CHECK[markdown-links]
 * still runs even when `validate-links.sh` itself is not executable.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = join(__dirname, "..", "..", "..", "..", "..");

const preCommitSource = readFileSync(
  join(repoRoot, "packages/arc-framework/arc/system/.internal/githooks/pre-commit"),
  "utf-8",
);
const projectPreCommitSource = readFileSync(
  join(repoRoot, ".arc/system/.internal/githooks/pre-commit"),
  "utf-8",
);

describe("pre-commit hook shell-script invocation", () => {
  // the pre-commit framework looks up a script's interpreter itself on Windows, where no /bin/bash exists
  it.each(["pre-commit", "pre-push", "commit-msg"])("finds %s's shell on PATH rather than at a fixed path", (hook) => {
    for (const root of ["packages/arc-framework/arc", ".arc"]) {
      const source = readFileSync(join(repoRoot, root, "system/.internal/githooks", hook), "utf-8");
      expect(source.split("\n")[0], root).toBe("#!/usr/bin/env bash");
    }
  });

  it("gives every hook check a unique lowercase kebab-case ID", () => {
    const headings = [...preCommitSource.matchAll(/^# CHECK[^\r\n]*$/gmu)];
    const ids = [...preCommitSource.matchAll(
      /^# CHECK\[([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\]: .+$/gmu,
    )].map((heading) => heading[1]);

    expect(headings.length).toBeGreaterThan(0);
    expect(ids).toHaveLength(headings.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("invokes validate-links.sh via bash instead of relying on the exec bit", () => {
    expect(preCommitSource).toMatch(
      /bash "\$\((?:dirname )?"\$0"\)\/\.\.\/scripts\/validate-links\.sh"/,
    );
  });

  it("does not directly execute nested .sh scripts", () => {
    const directShellInvocations = preCommitSource
      .split("\n")
      .filter((line) => {
        const trimmed = line.trim();
        return trimmed.includes("../scripts/")
          && trimmed.includes(".sh")
          && !trimmed.startsWith(". ")
          && !trimmed.includes('bash "$(dirname "$0")/../scripts/');
      });

    expect(directShellInvocations).toEqual([]);
  });

  it("keeps the project and packaged hook copies identical", () => {
    expect(projectPreCommitSource).toBe(preCommitSource);
  });
});
