/** Initialized built-CLI repositories shared as independent copies within each E2E file. */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { afterAll, expect } from "vitest";

import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { cleanupTempDir, createTempRepo, runArc } from "../e2e/helpers.js";
import {
  copyPreparedRepository,
  prepareRepositoryTemplate,
  type PreparedRepositoryShape,
  type PreparedRepositoryTemplate,
} from "./prepared-repository.js";

const execFileAsync = promisify(execFile);

/** Run a fixture Git command with the repository's configured hooks. */
async function git(cwd: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd, env: { ...process.env, ...env } });
  return stdout;
}

/** Init-only default or Claude starts, plus committed default or arc-in-git starts. */
type InitializedStart = "initialized" | "claude-initialized" | "initialized-and-committed" | "arc-in-git-and-committed";
type InitializedStore = "in-repo" | "ref";

const initializedTemplates = new Map<string, Promise<PreparedRepositoryTemplate>>();

function initializedShape(start: InitializedStart, selection: InitializedStore): PreparedRepositoryShape {
  return { kind: "plain", key: `errand-e2e-${start}-${selection}-v1` };
}

/** run `arc init` for the store shared by copies of this template */
async function buildInitializedStart(start: InitializedStart, store: InitializedStore): Promise<string> {
  const env = { [IN_REPO_STORE_OVERRIDE]: store === "in-repo" ? "1" : "" };
  const root = await createTempRepo();
  try {
    const pmMode = start === "arc-in-git-and-committed" ? ["--pm-mode", "arc-in-git"] : [];
    const tools = start === "claude-initialized" ? ["--tools", "claude"] : [];
    const init = await runArc(["init", "--yes", "--name", "test-project", ...pmMode, ...tools], root, { env });
    expect(init.exitCode, init.stderr || init.stdout).toBe(0);
    if (start === "initialized-and-committed" || start === "arc-in-git-and-committed") {
      await git(root, ["commit", "--allow-empty", "--no-verify", "-m", "init"], env);
    }
    return root;
  } catch (error) {
    await cleanupTempDir(root);
    throw error;
  }
}

/**
 * return the root of an independent copy of an initialized start, built on first use for its selected store
 * @param options - store to use, defaulting to the process's selection at the call
 */
export async function initializedRepository(
  start: InitializedStart,
  options?: { store: InitializedStore },
): Promise<string> {
  const selection = options?.store ?? (process.env[IN_REPO_STORE_OVERRIDE] ? "in-repo" : "ref");
  const shape = initializedShape(start, selection), key = `${start}:${selection}`;
  let template = initializedTemplates.get(key);
  if (template === undefined) {
    template = prepareRepositoryTemplate(shape, () => buildInitializedStart(start, selection));
    initializedTemplates.set(key, template);
  }
  return copyPreparedRepository(await template, shape);
}

afterAll(async () => {
  const built = await Promise.allSettled(initializedTemplates.values());
  await Promise.all(built.flatMap((result) => result.status === "fulfilled" ? [cleanupTempDir(result.value.root)] : []));
});
