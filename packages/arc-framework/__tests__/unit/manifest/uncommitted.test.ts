import { join, normalize, resolve } from "node:path";
import { describe, test, expect, vi } from "vitest";
import {
  plannedWritePaths, findUncommittedPaths, uncommittedChangesError,
} from "../../../src/lib/manifest/uncommitted.js";
import type { FileChangePlan } from "../../../src/lib/manifest/plan.js";
import type { GitExec } from "../../../src/lib/git/index.js";
import { UserFacingError } from "../../../src/lib/errors.js";

const PROJECT = resolve("/project");
const ARC = join(PROJECT, ".arc");

function planWith(overrides: Partial<FileChangePlan>): FileChangePlan {
  return { additions: [], removals: [], merges: [], skipped: [], reclassified: [], held: [], outputToTemplate: {}, ...overrides };
}

describe("plannedWritePaths", () => {
  test("names merges, additions, and Framework removals, but not kept or skipped files", () => {
    const plan = planWith({
      merges: [{ outputPath: "merged.md", templateFile: "merged.md", classification: "Configurable",
        pristineContent: undefined }],
      additions: [{ outputPath: "added.md", templateFile: "added.md", classification: "Framework" }],
      removals: [
        { outputPath: "removed.md", classification: "Framework" },
        { outputPath: "kept.md", classification: "Configurable" },
        { outputPath: "owned.md", classification: "Scaffolded" },
      ],
      skipped: [{ outputPath: "skipped.md", existingEntry: undefined }],
    });

    expect(plannedWritePaths(plan, ARC)).toEqual(["merged.md", "added.md", "removed.md"].map(file => join(ARC, file)));
  });
});

describe("findUncommittedPaths", () => {
  test("asks with relative paths and reads every uncommitted entry, skipping a rename's source", async () => {
    const exec = vi.fn<GitExec>(async () => ({
      stdout: "",
    })).mockResolvedValueOnce({
      stdout: "M  .arc/staged.md\0 M .arc/edited.md\0R  .arc/renamed.md\0.arc/old-name.md\0?? .arc/new.md\0",
      stderr: "",
    });

    const dirty = await findUncommittedPaths(exec, PROJECT, [join(ARC, "staged.md")]);

    expect(dirty).toEqual([".arc/staged.md", ".arc/edited.md", ".arc/renamed.md", ".arc/new.md"]);
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["--literal-pathspecs", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", join(".arc", "staged.md")],
      { cwd: PROJECT },
    );
  });

  test("adds written paths with either index flag and lists each unsafe path once", async () => {
    const exec = vi.fn<GitExec>()
      .mockResolvedValueOnce({ stdout: "M  .arc/staged.md\0", stderr: "" })
      .mockResolvedValueOnce({
        stdout: "h .arc/staged.md\0h .arc/assumed [draft].md\0S .arc/skipped.md\0s .arc/both.md\0H .arc/clean.md\0",
        stderr: "",
      });
    const paths = [".arc/staged.md", ".arc/assumed [draft].md", ".arc/skipped.md", ".arc/both.md", ".arc/clean.md"];

    await expect(findUncommittedPaths(exec, PROJECT, paths)).resolves.toEqual(paths.slice(0, -1));
    expect(exec).toHaveBeenNthCalledWith(2, "git",
      ["--literal-pathspecs", "ls-files", "-v", "-z", "--full-name", "--", ...paths.map(normalize)], { cwd: PROJECT });
  });

  test("asks nothing of Git when there are no files to check", async () => {
    const exec = vi.fn<GitExec>();

    expect(await findUncommittedPaths(exec, "/project", [])).toEqual([]);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe("uncommittedChangesError", () => {
  test("names each file and the remedy", () => {
    const err = uncommittedChangesError([".arc/system/arc-config.yml", ".arc/README.md"], "update");

    expect(err).toBeInstanceOf(UserFacingError);
    expect(err.code).toBe("manifest.uncommitted-changes");
    expect(err.whatHappened).toBe("update would rewrite files that have uncommitted changes");
    expect(err.why).toContain(".arc/system/arc-config.yml, .arc/README.md");
    expect(err.why).toContain("git update-index --no-assume-unchanged -- <path>");
    expect(err.why).toContain("git update-index --no-skip-worktree -- <path>");
    expect(err.whatToDo).toBe("Commit or stash these changes, then retry `arc update`.");
  });

  test("names reconfigure and its retry when reconfigure refuses", () => {
    const err = uncommittedChangesError([".arc/system/arc-config.yml"], "reconfigure");

    expect(err.whatHappened).toBe("reconfigure would rewrite files that have uncommitted changes");
    expect(err.why).toContain("Reconfiguring over them");
    expect(err.whatToDo).toBe("Commit or stash these changes, then retry `arc init --reconfigure`.");
  });
});
