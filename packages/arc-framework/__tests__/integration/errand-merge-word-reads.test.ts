/** whether a merge approval can be given ahead, read from a real repository and its stored Errand, with a stand-in for the host */
import { access, rm } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { createErrandMergeWordReads } from "../../src/handlers/errand-merge-word-reads.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { parseGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { readWordOffer, type WordOfferReads } from "../../src/lib/merge-word/offer.js";
import { ConflictRecordSchema } from "../../src/lib/store/conflict.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/index.js";
import { machineIdPath, readMachineIdFile } from "../../src/lib/store/machine-id.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { errandLog, MERGE_ENTRIES, OTHER_CLONE } from "../fixtures/merge-word-log.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { allowing, BRANCH, CLAIM, cloneOf, COMMON, CONFIG, errandCheckout as openErrandCheckout, failing, files, IDENTITY, numbered, ON, SLUG } from "../helpers/merge-word-checkout.js";
import { seedStore } from "../helpers/store/seed-store.js";

const identity = IDENTITY, TIME = "2026-12-23T00:00:00Z";

/** the checkout with an Errand in it, and a way to ask there as a command does */
async function errandCheckout(baseConfig?: string) {
  const checkout = await openErrandCheckout(baseConfig), { cwd, exec } = checkout;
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
  return { ...checkout, ask };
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
