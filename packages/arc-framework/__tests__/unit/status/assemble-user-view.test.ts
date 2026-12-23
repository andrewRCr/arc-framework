import { join, resolve } from "node:path";
import { describe, it, expect, vi } from "vitest";

import { assembleStatusUserView } from "../../../src/lib/status/assemble-user-view.js";
import type { ExecResult, GitExec } from "../../../src/lib/git/exec.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";

const REPO_ROOT = resolve("/repo");
const LINKED_ROOT = resolve("/repo-linked");

/**
 * Exec stub answering the reads the assembled view makes in local-only mode:
 * `for-each-ref` (local tracking refs) and `worktree list` (local branch union).
 * `ls-remote` is never reached on the local-only path.
 */
function makeExec(overrides: { forEachRef?: string; worktreeList?: string } = {}): GitExec {
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    if (args[0] === "for-each-ref") return { stdout: overrides.forEachRef ?? "", stderr: "" };
    if (args[0] === "worktree") {
      return { stdout: worktreePorcelainZ(overrides.worktreeList ?? ""), stderr: "" };
    }
    if (args[0] === "ls-remote") throw new Error("ls-remote must not run on the local-only path");
    return { stdout: "", stderr: "" };
  });
}

describe("assembleStatusUserView", () => {
  it("binds the seams and renders the two-section view over empty local state", async () => {
    const view = await assembleStatusUserView({
      cwd: resolve("/repo-with-no-planned-metas"),
      exec: makeExec(),
      identity: "andrew",
      teamMode: false,
      localOnly: true,
      readFile: () => Promise.reject(new Error("no cache")),
    });

    expect(view.source).toBe("rendered");
    expect(view.output).toContain("## In Flight");
    expect(view.output).toContain("## Ready");
    expect(view.output).toContain("No in-flight design units for `andrew`.");
    expect(view.output).toContain("No ready design units for `andrew`.");
  });

  it("short-circuits when no identity is resolved (the view is identity-scoped)", async () => {
    const exec = makeExec();
    const view = await assembleStatusUserView({
      cwd: REPO_ROOT,
      exec,
      identity: null,
      teamMode: false,
      localOnly: true,
      readFile: () => Promise.reject(new Error("unused")),
    });

    expect(view.source).toBe("no-identity");
    expect(exec).not.toHaveBeenCalled();
  });

  it("reads the STATUS.USER cache from the primary worktree when invoked from a linked worktree", async () => {
    const paths: string[] = [];
    const view = await assembleStatusUserView({
      cwd: LINKED_ROOT,
      exec: makeExec({
        worktreeList: [
          `worktree ${REPO_ROOT}`,
          "HEAD 1111111111111111111111111111111111111111",
          "branch refs/heads/main",
          "",
          `worktree ${LINKED_ROOT}`,
          "HEAD 2222222222222222222222222222222222222222",
          "branch refs/heads/feat/demo",
          "",
        ].join("\n"),
      }),
      identity: "andrew",
      teamMode: false,
      localOnly: false,
      readFile: (path) => {
        paths.push(path);
        return Promise.reject(new Error("no cache"));
      },
    });

    expect(view.source).toBe("cache-missing");
    expect(paths).toContain(join(REPO_ROOT, ".arc/user/andrew/STATUS.USER.md"));
  });

  it("writes a freshly rendered STATUS.USER cache to the primary worktree", async () => {
    const writes: Array<{ path: string; content: string }> = [];
    const mkdirs: string[] = [];

    const view = await assembleStatusUserView({
      cwd: LINKED_ROOT,
      exec: makeExec({
        worktreeList: [
          `worktree ${REPO_ROOT}`,
          "HEAD 1111111111111111111111111111111111111111",
          "branch refs/heads/main",
          "",
          `worktree ${LINKED_ROOT}`,
          "HEAD 2222222222222222222222222222222222222222",
          "branch refs/heads/feat/demo",
          "",
        ].join("\n"),
      }),
      identity: "andrew",
      teamMode: false,
      localOnly: true,
      readFile: () => Promise.reject(new Error("no cache")),
      mkdir: (path) => {
        mkdirs.push(path);
        return Promise.resolve();
      },
      writeFile: (path, content) => {
        writes.push({ path, content });
        return Promise.resolve();
      },
    });

    expect(view.source).toBe("rendered");
    expect(mkdirs).toEqual([join(REPO_ROOT, ".arc/user/andrew")]);
    expect(writes).toEqual([
      {
        path: join(REPO_ROOT, ".arc/user/andrew/STATUS.USER.md"),
        content: `${view.output}\n`,
      },
    ]);
  });
});
