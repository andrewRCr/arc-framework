/** whether a merge approval can be given ahead, read from a real repository and its stored Errand, with a stand-in for the host */
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { createErrandMergeWordReads } from "../../src/handlers/errand-merge-word-reads.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { parseGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { readWordOffer, type WordOfferReads } from "../../src/lib/merge-word/offer.js";
import { ConflictRecordSchema } from "../../src/lib/store/conflict.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../src/lib/store/index.js";
import { getOrCreateMachineId, machineIdPath, readMachineIdFile } from "../../src/lib/store/machine-id.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { errandLog, MERGE_ENTRIES, OTHER_CLONE } from "../fixtures/merge-word-log.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";
import { cleanupTempDir, createTempRepo, makeGitExec, readFile } from "../helpers/integration.js";
import { seedStore } from "../helpers/store/seed-store.js";

const SLUG = "tidy-imports", BRANCH = "chore/tidy-imports", CLAIM = "ab".repeat(16), identity = SlugSchema.parse("test-user");
const TIME = "2026-12-23T00:00:00Z";
const COMMON = "branch.base: main\nbranch.protection: full\nreview.standard_sources: [delegated-agent]\n";
const ON = `${COMMON}merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [secrets/*]\nmerge.given_ahead_max_lines: 20\n`;
const CONFIG = ".arc/system/arc-config.yml";
const numbered = (count: number) => Array.from({ length: count }, (_, index) => `line ${index}\n`).join("");

/** GitHub's answers for a base branch that requires the check `test` and takes a merge commit or a squash */
const allowing: HostedProcessRunner["run"] = async args => {
  const endpoint = args.at(-1) ?? "", print = (value: unknown) => ({ stdout: JSON.stringify(value), stderr: "" });
  if (args[1] === "graphql") return print(githubBranchWithoutClassicRules);
  if (endpoint === "repos/owner/repo") return print({ allow_merge_commit: true, allow_rebase_merge: false, allow_squash_merge: true });
  if (endpoint === "repos/owner/repo/branches/main") return print({ name: "main", protected: false });
  if (endpoint.startsWith("repos/owner/repo/rules/branches/main")) return print([[{ type: "required_status_checks",
    parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: "test" }] } }]]);
  throw new Error(`Unexpected GitHub request: ${args.join(" ")}`);
};
const files = { readFile: (path: string) => readFile(path, "utf8") };
/** the ID this clone has, or gets */
const cloneOf = (cwd: string) => getOrCreateMachineId({ commonGitDir: join(cwd, ".git"), identity, fs: files });
const failing: HostedProcessRunner["run"] = async () => { throw new Error("The host is out of reach."); };

/** a clone whose checkout holds an open Errand, over an origin whose base branch has the settings given */
async function errandCheckout(baseConfig = ON) {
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
  await git("config", "arc.identity", identity);
  await git("switch", "-c", BRANCH);
  const [stored] = await seedStore(cwd, identity, [{ reference: RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: SLUG } }),
    placement: { kind: "active" }, content: serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand",
      slug: SLUG, claimId: CLAIM, createdAt: TIME, updatedAt: TIME, intent: "Sort the imports.", branch: BRANCH, owner: identity, origin: "description",
      originEntry: null, state: "open", savedHead: null, changeRequest: null })) }]);
  if (stored === undefined) throw new Error("The Errand was not stored");
  await ensureWorktreeMarkerIgnored(cwd, exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: identity, createdAt: TIME, createdFor: { kind: "errand", slug: SLUG, claimId: CLAIM }, provisioning: "ready" });
  const log = recordReferences["work-item/autonomy-log"](stored.reference.owner);

  /** ask as a command does, in reads of its own, and keep each Git and host call */
  const ask = async (run = failing) => {
    const gitCalls: string[][] = [], hostCalls: string[][] = [];
    const recorded: GitExec = (command, args, options) => { gitCalls.push(args); return exec(command, args, options); };
    const command = new ReviewCommandReads(recorded);
    const offer = await command.run(async () => {
      const reads = command.forCheckout(cwd, { readIdentity: async () => identity });
      return readWordOffer(SLUG, createErrandMergeWordReads({ cwd, exec: reads.exec, store: reads.store, reads, identity,
        hostedRunner: { run: (args, options) => { hostCalls.push(args); return run(args, options); } } }));
    });
    return { offer, gitCalls, hostCalls };
  };
  const holdsLog = async () => (await new ReviewCommandReads(exec).forCheckout(cwd).live.read({ reference: log })).status === "ok";
  return { cwd, git, write, commit, log, ask, holdsLog, owner: stored.reference.owner,
    seedLog: (content: string) => seedStore(cwd, identity, [{ reference: log, content }]) };
}

it("fetches nothing and never calls the host where the base branch has the step off, whatever the checkout's copy says", async () => {
  const { cwd, git, write, ask, holdsLog } = await errandCheckout(`${COMMON}merge.given_ahead: false\n`);
  await write(CONFIG, ON);
  const tip = await git("rev-parse", "refs/remotes/origin/main"), { offer, gitCalls, hostCalls } = await ask();
  expect(offer).toMatchObject({ status: "not-offered", code: "step-off" });
  expect(hostCalls).toEqual([]);
  expect(gitCalls.filter(args => args.some(arg => ["fetch", "ls-remote", "pull", "push"].includes(arg)))).toEqual([]);
  // a fetch by any other way leaves this file
  await expect(access(join(cwd, ".git", "FETCH_HEAD"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await git("rev-parse", "refs/remotes/origin/main")).toBe(tip);
  expect(await holdsLog()).toBe(false);
});

it("offers the approval with this clone's own facts, and writes nothing to the store", async () => {
  const { cwd, git, write, commit, ask, log, owner } = await errandCheckout();
  await write("src/committed.ts", numbered(3));
  await commit();
  await write("src/new.ts", numbered(5));
  // a clone that has no ID yet gets one
  await rm(machineIdPath(join(cwd, ".git"), identity), { force: true });
  const refs = await git("for-each-ref"), { offer } = await ask(allowing);
  expect(offer).toEqual({ status: "offered", errand: { slug: SLUG, claimId: CLAIM, branch: BRANCH, workItem: owner }, base: "main", method: "merge",
    policy: canonicalDigest({ repository: "owner/repo", allowedMethods: ["merge", "squash"], stackPosition: "non-delivery" }),
    terms: { excludedPaths: ["secrets/*"], maxLines: 20, termsDigest: canonicalDigest({ excludedPaths: ["secrets/*"], maxLines: 20 }) },
    clone: await readMachineIdFile(files, machineIdPath(join(cwd, ".git"), identity)),
    log: { entries: [], observed: { reference: log, expected: null } }, change: { paths: 2, lines: 8 } });
  // the store is refs here, so this covers every record
  expect(await git("for-each-ref")).toBe(refs);
});

it("gives the log's entries with the version they were read at", async () => {
  const { cwd, ask, seedLog, log } = await errandCheckout();
  const clone = await cloneOf(cwd);
  const ending = { ...MERGE_ENTRIES.ending, clone }, [seeded] = await seedLog(errandLog(["11111111", ending]));
  expect((await ask(allowing)).offer).toMatchObject({ status: "offered", clone,
    log: { entries: [{ ...ending, id: "11111111" }], observed: { reference: log, expected: { version: seeded?.version, conflicts: [] } } } });
});

it("offers nothing where the log holds another clone's ending, and does not ask the host", async () => {
  const { ask, seedLog } = await errandCheckout();
  await seedLog(errandLog(["11111111", { ...MERGE_ENTRIES.ending, clone: OTHER_CLONE }]));
  expect(await ask()).toMatchObject({ offer: { status: "not-offered", code: "log-not-usable" }, hostCalls: [] });
});

it("offers nothing where the log has an open conflict", async () => {
  const { cwd, ask, seedLog, log, owner } = await errandCheckout();
  const content = errandLog(["11111111", { ...MERGE_ENTRIES.ending, clone: await cloneOf(cwd) }]), side = { content, section: "Log", label: { actor: "test-user", time: TIME } };
  await seedLog(content);
  await seedStore(cwd, identity, [{ reference: recordReferences["work-item/conflict-record"](owner, "0".repeat(64)), content: JSON.stringify(ConflictRecordSchema.parse({
    record: log, location: { kind: "entry", id: "11111111" }, base: "", baseSection: null, current: side, incoming: { ...side, content: "" } })) }], "merge");
  expect((await ask()).offer).toMatchObject({ status: "not-offered", code: "log-not-usable", reason: expect.stringContaining("open conflict") });
});

describe("the roles in the clone's own configuration", () => {
  const backing = (role: string) => async (git: (...args: string[]) => Promise<string>, cwd: string) => {
    const store = join(cwd, ".git", "arc", "store");
    await git("init", "--bare", store);
    await git(`--git-dir=${store}`, "remote", "add", "backing", "https://example.test/state.git");
    await git(`--git-dir=${store}`, "config", "remote.backing.arc-state", role);
  };
  const upstream = (role: string) => async (git: (...args: string[]) => Promise<string>) => {
    await git("remote", "add", "upstream", "https://example.test/upstream.git");
    await git("config", "remote.upstream.arc-state", role);
  };
  const origin = (role: string) => (git: (...args: string[]) => Promise<string>) => git("config", "remote.origin.arc-state", role);
  const apart = (git: (...args: string[]) => Promise<string>, cwd: string) => git("init", "--bare", join(cwd, ".git", "arc", "store"));
  it.each([
    ["its own publisher", [], true],
    ["neither a publisher nor a read source", [origin("off")], true],
    ["a store apart with its own publisher", [origin("off"), backing("push")], true],
    ["a store apart that publishes to another remote than the code's", [apart, origin("off"), upstream("push")], true],
    ["a store apart whose publisher is one of several remotes, where none is named origin and Git names none to push to",
      [apart, git => git("remote", "rename", "origin", "fork"), upstream("off")], true],
    ["a read source beside its publisher", [upstream("read")], false],
    ["two publishers", [upstream("push")], false],
    ["a store apart with the role left on the code's remote", [apart], false],
    ["a store apart with the role left on the remote that remote.pushDefault names",
      [apart, origin("off"), upstream("push"), git => git("config", "remote.pushDefault", "upstream")], false],
  ] as [string, ((git: (...args: string[]) => Promise<string>, cwd: string) => Promise<unknown>)[], boolean][])("with %s", async (_case, steps, allowed) => {
    const cwd = await createTempRepo("arc-merge-word-roles-"), exec = makeGitExec(cwd);
    onTestFinished(() => cleanupTempDir(cwd));
    const git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
    await git("remote", "add", "origin", "https://github.com/owner/repo.git");
    await origin("push")(git);
    for (const step of steps) await step(git, cwd);
    const { remotes } = createErrandMergeWordReads({ cwd, exec, identity, store: new ReviewCommandReads(exec).forCheckout(cwd).store });
    const errand = { slug: SLUG, claimId: CLAIM, branch: BRANCH, workItem: OwnerIdentitySchema.parse({ type: "work-item", name: SLUG }) };
    // the read after this one fails, so its code says that the roles were allowed
    const reads = { remotes, checkout: async () => ({ stateOffBranch: true, protection: "full", branch: BRANCH, errand }),
      baseCopy: async () => ({ branch: "main", commit: "c".repeat(40), settings: parseGivenAheadSettings(ON) }), log: () => Promise.reject(new Error("next")) };
    expect(await readWordOffer(SLUG, reads as unknown as WordOfferReads)).toMatchObject({ code: allowed ? "log-not-usable" : "state-not-own" });
  });
});

it("says to fetch where the clone has no copy of the base branch, and does not fetch it", async () => {
  const { git, ask } = await errandCheckout();
  await git("update-ref", "-d", "refs/remotes/origin/main");
  expect((await ask()).offer).toMatchObject({ status: "not-offered", code: "settings-unread", reason: expect.stringContaining("git fetch origin main") });
});

describe("the change, as the checkout holds it", () => {
  const over = { path: "src/long.ts", content: numbered(21) }, named = { path: "secrets/key.ts", content: "1\n" };
  it.each([["over the limit", over], ["in a named path", named]])("stops the offer with an untracked file %s, and not where Git ignores it", async (_case, { path, content }) => {
    const { write, ask } = await errandCheckout();
    await write(`${path}.log`, content);
    expect((await ask(allowing)).offer.status).toBe("offered");
    await write(path, content);
    expect(await ask()).toMatchObject({ offer: { status: "not-offered", code: "change-not-allowed" }, hostCalls: [] });
  });
  it.each([["over the limit", over], ["in a named path", named]])("stops the offer at a later ask with a change already committed %s", async (_case, { path, content }) => {
    const { write, commit, ask } = await errandCheckout();
    await write(path, content);
    await commit();
    expect((await ask()).offer).toMatchObject({ status: "not-offered", code: "change-not-allowed" });
  });
});

describe("the host", () => {
  it("has its own code where it can't be read", async () => {
    expect((await (await errandCheckout()).ask()).offer).toMatchObject({ status: "not-offered", code: "host-unread", reason: expect.stringContaining("out of reach") });
  });
  it("is not blamed for a merge.strategy that names no method", async () => {
    const { write, ask } = await errandCheckout();
    await write(CONFIG, `${ON}merge.strategy: fast\n`);
    expect((await ask(allowing)).offer).toMatchObject({ status: "not-offered", code: "rules-not-met", reason: expect.stringContaining("Set merge.strategy to") });
  });
});
