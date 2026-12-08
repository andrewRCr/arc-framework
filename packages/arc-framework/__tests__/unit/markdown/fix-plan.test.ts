/** Markdown fix corpus acquisition and per-path write validation. */
import { join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { prepareMarkdownFix, resolveMarkdownFixCorpus, type MarkdownFixIO } from "../../../src/lib/markdown/fix-plan.js";
import { runMarkdownFix, type MarkdownFixExecutionIO } from "../../../src/lib/markdown/fix.js";
import { MARKDOWN_SELECTION, validateExplicitMarkdownPaths } from "../../../src/lib/markdown/selection.js";
import { scriptGitExec, scriptRawGitExec, type GitExecScriptEntry } from "../../helpers/git-exec-fake.js";

function io(): MarkdownFixIO {
  return {
    exec: scriptGitExec([{ match: { prefix: ["ls-files"] }, responses: [{ stdout: "" }] }]).exec,
    rawGit: async () => { throw new Error("unexpected raw Git access"); },
    readProjectedSelection: async () => ({ status: "ok", paths: [] }),
    lstat: async () => { throw new Error("unexpected file access"); },
    realpath: async path => path,
    readText: async () => { throw new Error("unexpected content access"); },
  };
}

it.each([false, true])("refuses unavailable projection acquisition and recovers (throws=%s)", async throws => {
  const boundary = io();
  boundary.readProjectedSelection = async () => {
    if (throws) throw new Error("projection offline");
    return { status: "unavailable", reason: "projection offline" };
  };
  await expect(resolveMarkdownFixCorpus("/repo", boundary)).rejects.toThrow("projection offline");
  boundary.readProjectedSelection = async () => ({ status: "ok", paths: [] });
  await expect(resolveMarkdownFixCorpus("/repo", boundary)).resolves.toMatchObject({ paths: [] });
});

it("preserves Git enumeration failures instead of treating them as an empty corpus", async () => {
  const boundary = io();
  boundary.exec = scriptGitExec([{ match: { prefix: ["ls-files"] },
    responses: [{ failure: { exitCode: 128, stderr: "index unreadable" } }] }]).exec;
  await expect(resolveMarkdownFixCorpus("/repo", boundary)).rejects.toMatchObject({ code: "markdown.selection-failed" });
});

const root = resolve("repo");
const rootConfig = ".markdownlint-cli2.jsonc";
const checkoutDirectory = "checkout-admin";
const commonDirectory = "common-admin";
const checkoutGitDirectory = { stdout: join(root, checkoutDirectory) };
const directoryResolutionFailure = "Cannot resolve Git administration directories. Check the repository and retry.";

function fixFixture(paths: readonly string[], checkoutReads: GitExecScriptEntry["responses"] = [checkoutGitDirectory]) {
  const git = scriptGitExec([
    { match: ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], responses: [{ stdout: "" }] },
    { match: ["ls-files", "-z"], responses: [{ stdout: rootConfig }] },
    { match: ["rev-parse", "--absolute-git-dir"], responses: checkoutReads },
    { match: ["rev-parse", "--git-common-dir"], responses: [{ stdout: commonDirectory }] },
  ]);
  const rawGit = scriptRawGitExec([
    { match: ["hash-object", "--stdin"], responses: [{ stdout: Buffer.from("0".repeat(40)) }] },
    { match: { prefix: ["update-index"] }, responses: [{ stdout: Buffer.alloc(0) }] },
    { match: { prefix: ["ls-files", "-z", "--"] }, responses: [{ stdout: Buffer.from(paths.join("\0")) }] },
  ]);
  const execute = vi.fn<MarkdownFixExecutionIO["execute"]>().mockResolvedValue(0);
  const boundary: MarkdownFixExecutionIO = {
    execute,
    exec: git.exec,
    rawGit: rawGit.exec,
    readProjectedSelection: async () => ({ status: "ok", paths }),
    lstat: async path => ({
      isFile: () => path.endsWith(".md"),
      isDirectory: () => !path.endsWith(".md"),
      isSymbolicLink: () => false,
    }),
    realpath: async path => path,
    readText: async path => {
      if (path === join(root, rootConfig)) return JSON.stringify(MARKDOWN_SELECTION);
      throw Object.assign(new Error("File does not exist"), { code: "ENOENT" });
    },
  };
  return {
    boundary,
    execute,
    runFix: () => runMarkdownFix({ root, io: boundary, command: ["fix-markdown"] }),
    directoryReads: () => git.calls.filter(call => call.args[0] === "rev-parse").map(call => call.args[1]),
  };
}

it("reads each Git directory once per fix run across several candidates", async () => {
  const paths = ["first.md", "second.md", "third.md"];
  const { boundary, directoryReads } = fixFixture(paths);

  await expect(prepareMarkdownFix(root, boundary)).resolves.toEqual({ paths, skipped: [] });
  expect(directoryReads()).toEqual(["--absolute-git-dir", "--git-common-dir"]);

  await expect(prepareMarkdownFix(root, boundary)).resolves.toEqual({ paths, skipped: [] });
  expect(directoryReads()).toEqual([
    "--absolute-git-dir", "--git-common-dir", "--absolute-git-dir", "--git-common-dir",
  ]);
});

it.each([checkoutDirectory, commonDirectory])("skips a path inside %s and fixes its neighbors", async directory => {
  const path = `${directory}/notes.md`;
  const { boundary, execute, runFix } = fixFixture(["first.md", path, "last.md"]);

  await expect(runFix()).resolves.toEqual({
    paths: ["first.md", "last.md"],
    skipped: [{ path, reason: `Cannot format Git administration path: ${path}. Select a Markdown file in the worktree.` }],
    exitCode: 0,
  });
  expect(execute).toHaveBeenCalledExactlyOnceWith(["fix-markdown", ":first.md", ":last.md"], root);
  await expect(validateExplicitMarkdownPaths({
    ...boundary, root, paths: [path], operation: "mutate", allowIgnoredPaths: new Set([path]),
  })).rejects.toMatchObject({ code: "markdown.git-administration" });
});

it("retries directory resolution for the next candidate and reuses the recovered result", async () => {
  const { execute, runFix, directoryReads } = fixFixture(["first.md", "second.md", "third.md"], [
    { failure: { exitCode: 128, stderr: "checkout Git directory unavailable" } },
    checkoutGitDirectory,
  ]);

  await expect(runFix()).resolves.toEqual({
    paths: ["second.md", "third.md"],
    skipped: [{ path: "first.md", reason: directoryResolutionFailure }],
    exitCode: 0,
  });
  expect(execute).toHaveBeenCalledExactlyOnceWith(["fix-markdown", ":second.md", ":third.md"], root);
  expect(directoryReads()).toEqual([
    "--absolute-git-dir", "--git-common-dir", "--absolute-git-dir", "--git-common-dir",
  ]);
});

it("skips each candidate with the original reason when directory resolution keeps failing", async () => {
  const paths = ["first.md", "second.md"];
  const { boundary, execute, runFix, directoryReads } = fixFixture(paths);
  boundary.realpath = async path => {
    if (path === join(root, commonDirectory)) throw new Error("Git common directory unreadable");
    return path;
  };

  await expect(runFix()).resolves.toEqual({
    paths: [],
    skipped: paths.map(path => ({ path, reason: directoryResolutionFailure })),
    exitCode: 0,
  });
  expect(execute).not.toHaveBeenCalled();
  expect(directoryReads()).toEqual([
    "--absolute-git-dir", "--git-common-dir", "--absolute-git-dir", "--git-common-dir",
  ]);
});
