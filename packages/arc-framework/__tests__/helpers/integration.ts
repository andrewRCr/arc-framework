/**
 * Shared helpers for integration tests.
 *
 * Provides temp git repo setup and real I/O context construction. The full `arc init` runner lives in
 * `init-temp-repo.ts`.
 */

import {
  mkdtemp,
  rm,
  readFile,
  writeFile,
  mkdir,
  access,
  chmod,
  readdir,
  stat,
} from "node:fs/promises";
import { join, dirname, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { onTestFinished } from "vitest";

import type { IOContext } from "../../src/commands/init.js";
import type { GitExec } from "../../src/lib/git/index.js";
import type { GitExecInput } from "../../src/lib/errand/index.js";
import type { Manifest, FileEntry, Classification } from "../../src/lib/types.js";
import type { InitPromptResult } from "../../src/prompts/init-prompts.js";
import { MANIFEST_SCHEMA_VERSION } from "../../src/lib/constants.js";
import { createTempRepoCore, removeGitBackedDir } from "./temp-repo.js";
import { createExecaGitExec, createExecaGitExecInput } from "../../src/lib/git/process-executor.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { toForwardSlash } from "../../src/lib/fs.js";

export { commitAll } from "./temp-repo.js";

const execFileAsync = promisify(execFile);

/** Create a real GitExec bound to a specific cwd. */
export function makeGitExec(cwd: string): GitExec {
  const exec = createExecaGitExec();
  return async (cmd, args, options) =>
    await exec(cmd, args, { ...options, cwd: options?.cwd ?? cwd });
}

/**
 * Create a real stdin-fed git executor bound to a cwd — the {@link GitExecInput}
 * counterpart to {@link makeGitExec}, for plumbing (`hash-object --stdin`,
 * `mktree`) that reads its payload from stdin.
 */
export function makeGitExecInput(cwd: string): GitExecInput {
  const exec = createExecaGitExecInput();
  return async (args, input, options) =>
    await exec(args, input, { ...options, cwd: options?.cwd ?? cwd });
}

/** Create a real IOContext for a given cwd. */
export function makeIOContext(cwd: string): IOContext {
  return {
    writeEditorDocuments: async () => ({ ok: true, documents: [] }),
    readFile: (path) => readFile(path, "utf-8"),
    writeFile: (path, content) => writeFile(path, content, "utf-8"),
    mkdir: (path, opts) => mkdir(path, opts).then(() => undefined),
    access: (path) => access(path),
    chmod: (path, mode) => chmod(path, mode),
    exec: makeGitExec(cwd),
    // Inert virtual defaults — type-conformance only, not exercised by these
    // real-fs integration tests (none run concurrent runInit calls).
    exclusiveCreate: async () => {},
    removeFile: async () => {},
  };
}

/** SHA-256 hex digest of a string. */
export function sha256(content: string): string {
  return createHash("sha256").update(content, "utf-8").digest("hex");
}

/** Ensure a directory exists (recursive). */
export async function ensureDir(dirPath: string): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

/** Initialize a temp directory with git repo and config. */
export function createTempRepo(prefix = "arc-test-"): Promise<string> {
  return createTempRepoCore({ prefix });
}

/** Clean up a temp directory via the shared retry-safe removal primitive. */
export function cleanupTempDir(dir: string): Promise<void> {
  return removeGitBackedDir(dir);
}

/** Sensible defaults for InitPromptResult. Override only what matters per test. */
export const DEFAULT_PROMPTS: InitPromptResult = {
  project_name: "Test Project",
  tools: ["claude"],
  pm_mode: "none",
  team_mode: false,
};

/**
 * Recursively list files under a directory (relative paths).
 * Skips `system/.internal/` by default.
 */
export async function listFiles(
  dir: string,
  opts: { skipInternal?: boolean } = {},
): Promise<string[]> {
  const { skipInternal = true } = opts;
  const results: string[] = [];
  async function walk(current: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(current);
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = join(current, entry);
      // Listed with forward slashes on every platform, as the manifest keys them.
      const relPath = toForwardSlash(relative(dir, fullPath));
      // Skip generated bookkeeping artifacts (not part of the recipe-driven
      // file inventory). Recipe-installed machinery under system/.internal/
      // (githooks, scripts, skills) is real inventory and is still listed.
      if (
        skipInternal &&
        (relPath === "system/.internal/manifest.json" ||
          relPath === "system/.internal/pristine.json")
      ) {
        continue;
      }
      // Skip user/{identity}/ directories (gitignored personal workspace)
      if (/^user\/[^/]+\//.test(relPath)) continue;
      const s = await stat(fullPath);
      if (s.isDirectory()) {
        await walk(fullPath);
      } else {
        results.push(relPath);
      }
    }
  }
  await walk(dir);
  return results.sort();
}

// --- ARC Internal Path Helpers ---

/** Path to the manifest inside an ARC installation. */
export function manifestPath(cwd: string): string {
  return join(cwd, ".arc", "system", ".internal", "manifest.json");
}

/** Path to the pristine store inside an ARC installation. */
export function pristineStorePath(cwd: string): string {
  return join(cwd, ".arc", "system", ".internal", "pristine.json");
}

/** Read and parse the manifest from an ARC installation. */
export async function readManifestFile(cwd: string): Promise<Manifest> {
  const raw = await readFile(manifestPath(cwd), "utf-8");
  return JSON.parse(raw) as Manifest;
}

/** Read and parse the pristine store from an ARC installation. */
export async function readPristineStore(cwd: string): Promise<Record<string, string>> {
  const raw = await readFile(pristineStorePath(cwd), "utf-8");
  return JSON.parse(raw) as Record<string, string>;
}

/** Write a modified pristine store back (for tests that manipulate pristine state). */
export async function writePristineStore(cwd: string, store: Record<string, string>): Promise<void> {
  await writeFile(pristineStorePath(cwd), JSON.stringify(store, null, 2) + "\n", "utf-8");
}

/** Check whether a file exists. */
export async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

// --- ARC State Setup ---

/** File spec for setupInitialState. */
export interface FileSpec {
  content: string;
  classification: Classification;
}

/**
 * Set up a minimal ARC installation in a temp dir.
 * Writes .arc/ files, pristine.json, and manifest.json to .arc/system/.internal/.
 */
export async function setupInitialState(
  dir: string,
  files: Record<string, FileSpec>,
  installConfig?: Manifest["install_config"],
): Promise<void> {
  const arcDir = join(dir, ".arc");
  const internalDir = join(arcDir, "system", ".internal");

  const manifestFiles: Record<string, FileEntry> = {};
  const pristineStore: Record<string, string> = {};

  for (const [path, { content, classification }] of Object.entries(files)) {
    await ensureDir(dirname(join(arcDir, path)));
    await writeFile(join(arcDir, path), content, "utf-8");

    if (classification !== "Scaffolded") {
      pristineStore[path] = content;
    }

    manifestFiles[path] = {
      classification,
      pristine_hash: sha256(content),
    };
  }

  const manifest: Manifest = {
    schema_version: MANIFEST_SCHEMA_VERSION,
    framework_version: "0.0.0",
    installed_at: "2026-01-01T00:00:00.000Z",
    install_config: installConfig ?? {
      project_name: "Test Project",
      pm_mode: "none",
      tools: [],
    },
    files: manifestFiles,
  };

  await ensureDir(internalDir);
  await writeFile(
    join(internalDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf-8",
  );
  await writeFile(
    join(internalDir, "pristine.json"),
    JSON.stringify(pristineStore, null, 2) + "\n",
    "utf-8",
  );
}

/**
 * Create a temporary directory populated with given file contents.
 * Caller is responsible for cleanup via cleanupTempDir().
 */
export async function createTemplateDir(
  files: Record<string, string>,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "arc-templates-"));
  for (const [path, content] of Object.entries(files)) {
    await ensureDir(dirname(join(dir, path)));
    await writeFile(join(dir, path), content, "utf-8");
  }
  return dir;
}

// --- Personal command I/O ---

import type { DirEntry } from "../../src/lib/git/index.js";
import type { UserIOContext } from "../../src/commands/user.js";

/** Create a real UserIOContext for a temp repo. */
export function makeUserIO(cwd: string): UserIOContext {
  return {
    ...createUserIOContext(),
    exec: makeGitExec(cwd),
    execInput: makeGitExecInput(cwd),
  };
}

/** Create a commit in a temp repo. Returns the commit hash.
 *  Bypasses hooks — these are scaffolding commits for test setup, not hook tests. */
export async function makeCommit(cwd: string, message: string): Promise<string> {
  await execFileAsync(
    "git", ["-c", "core.hooksPath=/dev/null", "commit", "--allow-empty", "-m", message],
    { cwd },
  );
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd });
  return stdout.trim();
}

/** Registration seam compatible with Vitest's per-test completion hook. */
export type TestFinishedRegistrar = (handler: () => Promise<void>) => void;

/** Bare-remote cleanup ownership. */
export interface AddBareRemoteOptions {
  /** Object format matching the working repository when it is not the default. */
  objectFormat?: "sha1" | "sha256";
  /** Explicit registrar for per-test cleanup; defaults to Vitest's current test. */
  registerCleanup?: TestFinishedRegistrar;
  /** Setup-hook escape hatch when an existing `afterEach` owns the returned path. */
  callerOwnsCleanup?: boolean;
}

/**
 * Create a bare remote repo, add it as origin, and register per-test cleanup.
 *
 * @param cwd - Working repository that receives the remote.
 * @param options - Cleanup registrar or explicit setup-hook ownership.
 * @returns The bare remote path for callers that need to inspect it.
 */
export async function addBareRemote(
  cwd: string,
  options: AddBareRemoteOptions = {},
): Promise<string> {
  if (options.callerOwnsCleanup === true && options.registerCleanup !== undefined) {
    throw new Error("Bare remote cleanup cannot be both registered and caller-owned");
  }
  const registerCleanup = options.callerOwnsCleanup === true
    ? undefined
    : (options.registerCleanup ?? onTestFinished);
  const remoteDir = await mkdtemp(join(tmpdir(), "arc-remote-"));
  let originAdded = false;
  try {
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", ...(options.objectFormat ? [`--object-format=${options.objectFormat}`] : []), remoteDir]);
    await execFileAsync("git", ["remote", "add", "origin", remoteDir], { cwd });
    originAdded = true;
    await execFileAsync("git", ["push", "-u", "origin", "HEAD"], { cwd });
    registerCleanup?.(async () => removeGitBackedDir(remoteDir));
    return remoteDir;
  } catch (error) {
    if (originAdded) {
      await execFileAsync("git", ["remote", "remove", "origin"], { cwd }).catch(() => undefined);
    }
    await removeGitBackedDir(remoteDir);
    throw error;
  }
}

// Re-export for convenience
export { readFile, writeFile, mkdir, rm, readdir, stat, join, dirname };
// Re-export the teardown primitive so integration tests route inline
// git-backed removals through it without reaching past the tier helper.
export { removeGitBackedDir };
export {
  copyPreparedRepository,
  prepareRepositoryTemplate,
  PREPARED_REMOTE_PATH,
  PREPARED_WORKTREE_PATH,
} from "./prepared-repository.js";
export type {
  PreparedRepositoryKind,
  PreparedRepositoryShape,
  PreparedRepositoryTemplate,
} from "./prepared-repository.js";
export { execFileAsync };
export type { IOContext, GitExec, GitExecInput, InitPromptResult, Manifest, DirEntry, UserIOContext };
