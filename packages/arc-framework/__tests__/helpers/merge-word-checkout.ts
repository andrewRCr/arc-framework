/** a real repository whose checkout holds an open Errand in its store, over an origin with settings of its own, and a stand-in for the host */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { onTestFinished } from "vitest";

import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { RecordReferenceSchema, recordReferences } from "../../src/lib/store/index.js";
import { getOrCreateMachineId } from "../../src/lib/store/machine-id.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import type { ErrandMergeWordDependencies } from "../../src/handlers/errand-merge-word.js";
import { githubBranchWithoutClassicRules } from "./github-branch-rules.js";
import { cleanupTempDir, createTempRepo, makeGitExec, readFile } from "./integration.js";
import { seedStore } from "./store/seed-store.js";

export const SLUG = "tidy-imports", BRANCH = "chore/tidy-imports", CLAIM = "ab".repeat(16), IDENTITY = SlugSchema.parse("test-user");
const TIME = "2026-12-23T00:00:00Z";
/** settings with review on and full protection, and the same with the step on */
export const COMMON = "branch.base: main\nbranch.protection: full\nreview.standard_sources: [delegated-agent]\n";
export const ON = `${COMMON}merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [secrets/*]\nmerge.given_ahead_max_lines: 20\n`;
export const CONFIG = ".arc/system/arc-config.yml";
/** a file of this many lines */
export const numbered = (count: number) => Array.from({ length: count }, (_, index) => `line ${index}\n`).join("");

/** GitHub's answers for a base branch that requires the check `test` and takes a merge commit or a squash */
export const allowing: HostedProcessRunner["run"] = async args => {
  const endpoint = args.at(-1) ?? "", print = (value: unknown) => ({ stdout: JSON.stringify(value), stderr: "" });
  if (args[1] === "graphql") return print(githubBranchWithoutClassicRules);
  if (endpoint === "repos/owner/repo") return print({ allow_merge_commit: true, allow_rebase_merge: false, allow_squash_merge: true });
  if (endpoint === "repos/owner/repo/branches/main") return print({ name: "main", protected: false });
  if (endpoint.startsWith("repos/owner/repo/rules/branches/main")) return print([[{ type: "required_status_checks",
    parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: "test" }] } }]]);
  throw new Error(`Unexpected GitHub request: ${args.join(" ")}`);
};
/** how a clone's ID is read */
export const files = { readFile: (path: string) => readFile(path, "utf8") };
/** the ID this clone has, or gets */
export const cloneOf = (cwd: string) => getOrCreateMachineId({ commonGitDir: join(cwd, ".git"), identity: IDENTITY, fs: files });
/** a host that can't be read, which also fails a test that should never reach it */
export const failing: HostedProcessRunner["run"] = async () => { throw new Error("The host is out of reach."); };
/** whether a Git call could reach a remote */
export const reachesRemote = (args: readonly string[]): boolean => args.some(arg => ["fetch", "ls-remote", "pull", "push"].includes(arg));

/** a clone whose checkout holds an open Errand, over an origin whose base branch has the settings given */
export async function errandCheckout(baseConfig = ON) {
  const cwd = await createTempRepo("arc-merge-word-reads-");
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd), git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
  const write = async (path: string, content: string) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
  };
  const commit = async () => { await git("add", "-A"); await git("commit", "-m", "change"); };
  await write(CONFIG, baseConfig);
  await write(".gitignore", "*.log\n");
  await commit();
  // the address names the repository on the host, and Git itself goes to a folder
  const origin = join(cwd, ".git", "fixture-origin.git");
  await git("init", "--bare", "--initial-branch=main", origin);
  await git("remote", "add", "origin", "https://github.com/owner/repo.git");
  await git("config", `url.${origin}.insteadOf`, "https://github.com/owner/repo.git");
  await git("push", "origin", "main");
  await git("config", "remote.origin.arc-state", "push");
  await git("config", "arc.identity", IDENTITY);
  await git("switch", "-c", BRANCH);
  const [stored] = await seedStore(cwd, IDENTITY, [{ reference: RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: SLUG } }),
    placement: { kind: "active" }, content: serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand",
      slug: SLUG, claimId: CLAIM, createdAt: TIME, updatedAt: TIME, intent: "Sort the imports.", branch: BRANCH, owner: IDENTITY, origin: "description",
      originEntry: null, state: "open", savedHead: null, changeRequest: null })) }]);
  if (stored === undefined) throw new Error("The Errand was not stored");
  await ensureWorktreeMarkerIgnored(cwd, exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: IDENTITY, createdAt: TIME, createdFor: { kind: "errand", slug: SLUG, claimId: CLAIM }, provisioning: "ready" });
  const log = recordReferences["work-item/autonomy-log"](stored.reference.owner);

  /** the log's text as the store holds it now, or null where there is none */
  const heldLog = async () => {
    const read = await new ReviewCommandReads(exec).forCheckout(cwd).live.read({ reference: log });
    if (read.status === "refused" && read.refusal.code !== "not-found") throw new Error(read.refusal.condition);
    return read.status === "ok" ? read.result.content : null;
  };
  return { cwd, exec, git, write, commit, log, heldLog, holdsLog: async () => await heldLog() !== null, owner: stored.reference.owner,
    seedLog: (content: string) => seedStore(cwd, IDENTITY, [{ reference: log, content }]) };
}

/**
 * run one command at its handler with `--json`, and keep what it answered, its exit code and each Git and host call
 * @param afterGit - what happens once a Git call has answered, before the command sees the answer
 */
export async function runMergeWord({ cwd, exec }: Pick<Awaited<ReturnType<typeof errandCheckout>>, "cwd" | "exec">,
  run: (dependencies: Partial<ErrandMergeWordDependencies>) => Promise<void>, host = failing, afterGit: (args: readonly string[]) => Promise<void> = async () => {}) {
  const gitCalls: string[][] = [], hostCalls: string[][] = [], printed: string[] = [], exitCodes: number[] = [];
  await run({ resolveRoot: () => cwd,
    exec: async (command, args, options) => {
      gitCalls.push(args);
      const answer = await exec(command, args, { cwd, ...options });
      await afterGit(args);
      return answer;
    },
    hostedRunner: { run: (args, options) => { hostCalls.push(args); return host(args, options); } },
    write: text => { printed.push(text); }, setExitCode: code => { exitCodes.push(code); } });
  const [exitCode] = exitCodes;
  return { answer: JSON.parse(printed.join("\n")) as Record<string, unknown>, exitCode, gitCalls, hostCalls,
    /** the calls that could reach a remote */
    remoteCalls: gitCalls.filter(reachesRemote) };
}
