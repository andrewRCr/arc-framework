/** the log a merge given ahead goes by, in a real store: brought up to date first, never gone by where it may not be whole, and written before the merge is sent */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { appendToErrandLog } from "../../src/lib/merge-word/errand-log-append.js";
import { runStoreRemote } from "../../src/lib/store/create.js";
import { CommitShaSchema } from "../../src/lib/store/links.js";
import { machineIdPath } from "../../src/lib/store/machine-id.js";
import { OwnerIdentitySchema, RecordReferenceSchema, type PullResult, type Store } from "../../src/lib/store/index.js";
import type { AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { createGivenAheadMergeDependencies } from "../../src/scripts/integration/errand-merge-word-composition.js";
import { readErrandWordLog, type CurrentErrandLog, type ErrandWordLog } from "../../src/scripts/integration/errand-merge-word-log.js";
import { mergeErrandGivenAhead } from "../../src/scripts/integration/errand-merge-word.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { drawingFrom, errandLog, OTHER_CLONE, WRITTEN_AT } from "../fixtures/merge-word-log.js";
import { act, clear, ENDING, ending, givenAheadErrand, LATER, movingBase, WORD, word, type GivenAheadArranged } from "../helpers/given-ahead-errand.js";
import { withCompetingBatch } from "../helpers/store/decompose-harness.js";
import { errandInTwoClones, provenance } from "../helpers/store/errand-log-clones.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { success } from "../helpers/store/suite-tools.js";

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

const errand = { slug: "tidy-imports", claimId: "ab".repeat(16) };

/** an Errand that two clones share, whose log the first clone can bring up to date and read, over the store it opens itself or a given one */
async function shared() {
  const two = await errandInTwoClones(), { h: { a, b, origin }, log } = two;
  const add = async (store: Store, id: string, entry: AutonomyEntry): Promise<void> => {
    const added = await appendToErrandLog(store, { log: { reference: log }, entry, provenance, draw: { at: WRITTEN_AT, random: drawingFrom(id) } });
    if (added.status === "refused") throw new Error(added.refusal.condition);
  };
  const notices: string[] = [];
  const read = (store?: Store, which = errand): Promise<ErrandWordLog> => {
    const command = new ReviewCommandReads(createExecaGitExec());
    return command.run(() => readErrandWordLog({ cwd: a.root, identity: "andrew", errand: which, writeNotice: line => notices.push(line),
      reads: command.forCheckout(a.root, { readIdentity: async () => SlugSchema.parse("andrew"), ...(store === undefined ? {} : { store }) }) }));
  };
  /** a merge at the stand-in host, each run of which reads and writes this clone's log as one command does */
  const merging = (arranged?: GivenAheadArranged, store?: Store) => {
    const merge = givenAheadErrand(undefined, arranged);
    return { ...merge, merge: () => {
      const command = new ReviewCommandReads(createExecaGitExec());
      return command.run(() => {
        const reads = command.forCheckout(a.root, { readIdentity: async () => SlugSchema.parse("andrew"), ...(store === undefined ? {} : { store }) });
        const { readWordLog, recordAdmission } = createGivenAheadMergeDependencies(merge.dependencies, { reads, cwd: a.root, identity: "andrew", errand });
        return mergeErrandGivenAhead(merge.request, { ...merge.dependencies, readWordLog, recordAdmission });
      });
    } };
  };
  const git = (...args: string[]) => a.exec("git", args);
  return { ...two, a, b, origin, add, read, merging, git, notices, clone: () => readFile(machineIdPath(join(a.root, ".git"), "andrew"), "utf8"),
    role: (remote: string, role: string) => git("config", `remote.${remote}.arc-state`, role), nowhere: join(a.root, "nowhere.git") };
}

function read(log: ErrandWordLog): CurrentErrandLog {
  if (log.status !== "read") throw new Error(`Not read: ${JSON.stringify(log)}`);
  return log;
}
const idsIn = ({ log }: CurrentErrandLog): string[] => log.status === "read" ? log.entries.map(({ id }) => id) : [];
const unread = (...conditions: object[]) => ({ status: "unread", conditions: conditions.map(each => expect.objectContaining({ condition: "word", ...each })) });

describe("a clone whose log a publisher keeps whole", () => {
  it("reads the log with what another clone published, this clone's ID and the version it was read at", async () => {
    const f = await shared();
    await f.add(f.a.store, ENDING, ending);
    await f.sync();
    await f.add(f.b.store, LATER, { ...ending, clone: OTHER_CLONE });
    success(await f.b.store.push());
    const log = read(await f.read()), held = await f.held(f.a.store);
    expect(idsIn(log).sort()).toEqual([ENDING, LATER].sort());
    expect(log.clone).toBe((await f.clone()).trim());
    expect(log.observed).toEqual({ reference: f.log, expected: { version: held?.version, conflicts: [] } });
  });

  it("reads an Errand that has no log as a whole log with nothing in it", async () => {
    const f = await shared();
    expect(read(await f.read())).toMatchObject({ log: { status: "read", entries: [], malformed: [], unknown: [] }, observed: { reference: f.log, expected: null } });
  });

  it("sees an ending another clone published, and no merge is sent", async () => {
    const f = await shared();
    await f.read();
    const clone = (await f.clone()).trim();
    await f.add(f.a.store, ENDING, { ...ending, clone });
    await f.add(f.a.store, WORD, { ...word, clone });
    await f.sync();
    await f.add(f.b.store, LATER, { ...ending, clone: OTHER_CLONE });
    success(await f.b.store.push());
    const { host, merge } = f.merging();
    expect(await merge()).toMatchObject({ state: "approval-needed", conditions: [{ reason: "other-clone" }, { reason: "unlisted-ending" }] });
    expect(host).toMatchObject({ lifts: 0, merges: 0, merged: false });
  });
});

describe("a merge admitted in the log", () => {
  const unsent = { locked: true, lifts: 0, merges: 0, merged: false };
  /** a log that holds an approval this clone gave, and each entry it holds that admits a merge */
  const approved = async () => {
    const f = await shared();
    await f.read();
    const clone = (await f.clone()).trim();
    await f.add(f.a.store, ENDING, { ...ending, clone });
    await f.add(f.a.store, WORD, { ...word, clone });
    const acts = async () => { const { log } = read(await f.read()); return log.status === "read" ? log.entries.filter(({ type }) => type === "act") : []; };
    return { ...f, clone, acts };
  };

  it("holds one entry that names the approval, with a member for each condition", async () => {
    const f = await approved(), { host, merge } = f.merging();
    expect(await merge()).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(await f.acts()).toEqual([{ ...act, id: expect.stringMatching(/^[0-9a-f]{8}$/u) }]);
    expect(host).toMatchObject({ lifts: 1, merges: 1, merged: true });
  });

  it("is run again where an ending was written after the approval was read, and that run has the merge asked for", async () => {
    const f = await approved();
    let asked = false;
    // another session of this clone asks the person something while the conditions are read
    const { host, request, merge } = f.merging({ conditions: { readSettings: async base => {
      if (!asked) await f.add(f.a.store, LATER, { ...ending, clone: f.clone });
      asked = true;
      return clear.readSettings(base);
    } } });
    const stopped = await merge();
    expect(stopped).toMatchObject({ state: "conditions-unread", nextAction: "retry", conditions: [{ condition: "word", reason: "log-changed" }],
      continuation: { kind: "remedy", remedy: { stdin: request } } });
    expect(await f.acts()).toEqual([]);
    expect(host).toMatchObject(unsent);
    expect(await merge()).toMatchObject({ state: "approval-needed", conditions: [{ condition: "word", reason: "unlisted-ending" }] });
    expect(await f.acts()).toEqual([]);
    expect(host).toMatchObject(unsent);
  });

  it("is admitted for one of two runs that read the same log", async () => {
    const f = await approved();
    let waiting = 0, release = (): void => {};
    const both = new Promise<void>(resolve => { release = resolve; });
    const { host, merge } = f.merging({ conditions: { readSettings: async base => { if (++waiting === 2) release(); await both; return clear.readSettings(base); } } });
    const results = await Promise.all([merge(), merge()]);
    expect(results.map(({ state }) => state).sort()).toEqual(["conditions-unread", "merged"]);
    expect(await f.acts()).toHaveLength(1);
    expect(host).toMatchObject({ lifts: 1, merges: 1 });
  });

  it("is not sent where the store refuses the entry, and is sent once what it names is put right", async () => {
    const f = await approved(), refusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.",
      remedy: { text: "Wait for the other command." } } as const;
    const { host, merge } = f.merging(undefined, withCompetingBatch(f.a.store, async () => {}, refusal));
    expect(await merge()).toMatchObject({ state: "conditions-unread", conditions: [{ condition: "word", reason: "log-unwritten",
      detail: expect.stringContaining("The store is locked."), repair: "Wait for the other command." }] });
    expect(await f.acts()).toEqual([]);
    expect(host).toMatchObject(unsent);
    expect(await merge()).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(await f.acts()).toHaveLength(1);
  });

  it("holds an entry of its own for each run that was let past the conditions, each at the base that run read", async () => {
    const f = await approved(), merging = f.merging();
    movingBase(merging);
    expect(await merging.merge()).toMatchObject({ state: "merge-retry" });
    expect(merging.host).toMatchObject({ locked: true, merges: 1, merged: false });
    expect(await merging.merge()).toMatchObject({ state: "merged", nextAction: "complete" });
    const bases = (await f.acts()).map(entry => entry.type === "act" ? entry.evidence?.settings : undefined);
    expect(bases.sort()).toEqual(["a".repeat(40), "b".repeat(40)]);
    expect(merging.host).toMatchObject({ lifts: 2, merges: 2 });
  });
});

describe("a clone in which no remote has a role", () => {
  const withLog = async () => { const f = await shared(); await f.add(f.a.store, ENDING, ending); return f; };

  it("reads its own log as whole where it has no remote", async () => {
    const f = await withLog();
    await f.git("remote", "remove", "origin");
    expect(idsIn(read(await f.read()))).toEqual([ENDING]);
  });

  it("reads its own log as whole where every remote is off", async () => {
    const f = await withLog();
    await f.git("remote", "add", "second", f.nowhere);
    await f.role("second", "off");
    // the command that turns a remote off moves the store where no remote is to publish it
    expect(await runStoreRemote(f.a.ports, { remote: "origin", role: "off" })).toMatchObject({ status: "ok" });
    expect(success(await f.a.store.pull())).toEqual({ states: [{ status: "no-remote" }], pulls: [] });
    expect(idsIn(read(await f.read()))).toEqual([ENDING]);
  });

  it("names the move to finish where a remote was turned off by hand and the store still sits where that remote publishes it", async () => {
    const f = await withLog();
    await f.role("origin", "off");
    expect(await f.read()).toEqual(unread({ reason: "state-reported", repair: expect.stringContaining("arc store migrate") }));
  });

  it("reads its own log as whole where its remote has no role and holds no ARC state", async () => {
    const f = await withLog(), empty = join(f.a.root, "empty.git");
    await f.git("init", "--bare", empty);
    await f.git("remote", "set-url", "origin", empty);
    await f.git("config", "--unset", "remote.origin.arc-state");
    expect(success(await f.a.store.pull())).toMatchObject({ states: [{ status: "designation-needed", remote: "origin" }], pulls: [] });
    expect(idsIn(read(await f.read()))).toEqual([ENDING]);
  });

  it("reads its own log as whole where a remote without a role can't be reached", async () => {
    const f = await withLog();
    await f.git("remote", "set-url", "origin", f.nowhere);
    await f.git("config", "--unset", "remote.origin.arc-state");
    expect(success(await f.a.store.pull())).toMatchObject({ states: [], pulls: [{ status: "failed", role: "candidate" }] });
    expect(idsIn(read(await f.read()))).toEqual([ENDING]);
  });

  it("goes by what the first pull fetched where that pull gave the remote its role", async () => {
    const f = await withLog();
    await seedProjectIdentity(f.a.root, SlugSchema.parse("andrew"));
    await f.sync();
    await f.add(f.b.store, LATER, ending);
    success(await f.b.store.push());
    await f.git("config", "--unset", "remote.origin.arc-state");
    expect(idsIn(read(await f.read())).sort()).toEqual([ENDING, LATER].sort());
    expect((await f.git("config", "--get", "remote.origin.arc-state")).stdout.trim()).toBe("push");
  });
});

describe("a clone with a read source", () => {
  it.each<{ name: string; arrange: (f: Awaited<ReturnType<typeof shared>>) => Promise<unknown> }>([
    { name: "beside a publisher", arrange: async () => {} },
    { name: "alone", arrange: f => f.role("origin", "off") },
    { name: "whose pull fails", arrange: f => f.git("remote", "set-url", "upstream", f.nowhere) },
  ])("names the source and pulls nothing: $name", async ({ arrange }) => {
    const f = await shared(), pull = vi.fn<Store["pull"]>();
    await f.git("remote", "add", "upstream", f.origin);
    await f.role("upstream", "read");
    await arrange(f);
    expect(await f.read({ ...f.a.store, pull })).toEqual({ status: "read-source", remotes: ["upstream"] });
    expect(pull).not.toHaveBeenCalled();
    expect(await f.read()).toEqual({ status: "read-source", remotes: ["upstream"] });
  });
});

describe("a pull that does not show the log is whole", () => {
  it("names a publisher that can't be reached, with the pull's own repair", async () => {
    const f = await shared();
    await f.git("remote", "set-url", "origin", f.nowhere);
    const failed = success(await f.a.store.pull()).pulls[0];
    if (failed?.status !== "failed") throw new Error("Expected the pull to fail");
    expect(await f.read()).toEqual(unread({ reason: "pull-failed", detail: expect.stringContaining("origin"), repair: expect.stringContaining(failed.failure.remedy.text) }));
  });

  it("names two publishers", async () => {
    const f = await shared();
    await f.git("remote", "add", "second", f.origin);
    await f.role("second", "push");
    expect(await f.read()).toEqual(unread({ reason: "state-reported", detail: expect.stringContaining("origin, second"), repair: expect.stringContaining("arc store remote") }));
  });

  it("names a layout that is half moved", async () => {
    const f = await shared();
    await mkdir(join(f.a.root, ".git", "arc", "store"), { recursive: true });
    await f.git("init", "--bare", join(f.a.root, ".git", "arc", "store"));
    // the log is still in the store that was moved from, so the read misses it too
    expect(await f.read()).toEqual(unread({ reason: "state-reported", detail: expect.stringContaining("code remote carries push") },
      { reason: "state-reported", repair: expect.stringContaining("arc store migrate") }, { reason: "log-unread" }));
  });

  const explained = { condition: "It went wrong.", remedy: { text: "Put it right.", argv: ["arc", "status"] } };
  const state = (...states: PullResult["states"]): PullResult => ({ states, pulls: [pulled()] });
  const pulled = (...notices: PullResult["pulls"][number]["notices"]): PullResult["pulls"][number] =>
    ({ status: "pulled", role: "state", remote: "origin", families: ["work-item"], notices });
  const commit = (digit: string) => CommitShaSchema.parse(digit.repeat(40)), ref = "refs/arc/work/one", other = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "alpha" } });

  it.each<{ name: string; pull: PullResult; reason: string }>([
    { name: "a move left unfinished", pull: state({ status: "move-unfinished", ...explained }), reason: "state-reported" },
    { name: "a store that moved", pull: state({ status: "moved", remote: "origin", remedy: explained.remedy }), reason: "state-reported" },
    { name: "no identity", pull: state({ status: "no-identity", families: ["personal"], remedy: explained.remedy }), reason: "state-reported" },
    { name: "a question about another remote", pull: state({ status: "designation-needed", remote: "second", choices: ["push"], remedy: explained.remedy }), reason: "state-reported" },
    { name: "a diverged history, which names no item", pull: { states: [], pulls: [pulled({ kind: "history-diverged", ref, local: commit("1"), remote: commit("2"), ...explained })] }, reason: "pull-notice" },
    { name: "a corrupt namespace", pull: { states: [], pulls: [pulled({ kind: "namespace-corrupt", ref, ...explained })] }, reason: "pull-notice" },
    { name: "a tracked ref that was not updated", pull: { states: [], pulls: [pulled({ kind: "tracking-update-failed", ref, ...explained })] }, reason: "pull-notice" },
    { name: "an end of this Errand, by its name alone", pull: { states: [], pulls: [pulled({ kind: "end-withdrawn", item: OwnerIdentitySchema.parse({ type: "work-item", name: "tidy-imports" }), ...explained })] }, reason: "pull-notice" },
  ])("names $name, with the pull's own repair", async ({ pull, reason }) => {
    const f = await shared();
    expect(await f.read({ ...f.a.store, pull: async () => ({ status: "ok", result: pull }) }))
      .toEqual(unread({ reason, detail: expect.any(String), repair: "Put it right. arc status" }));
  });

  it("names a pull the store refused", async () => {
    const f = await shared(), refusal = { code: "lock-held", class: "recoverable", lock: "state", ...explained } as const;
    expect(await f.read({ ...f.a.store, pull: async () => ({ status: "refused", refusal }) }))
      .toEqual(unread({ reason: "pull-refused", detail: expect.stringContaining("It went wrong."), repair: "Put it right. arc status" }));
  });

  it("names a publisher from which nothing was pulled", async () => {
    const f = await shared();
    expect(await f.read({ ...f.a.store, pull: async () => ({ status: "ok", result: { states: [], pulls: [] } }) }))
      .toEqual(unread({ reason: "pull-mismatch", repair: expect.stringContaining("arc store remote") }));
  });

  it("names a read source that appeared with the pull", async () => {
    const f = await shared();
    await f.git("remote", "add", "upstream", f.origin);
    const pull: Store["pull"] = async input => { const result = await f.a.store.pull(input); await f.role("upstream", "read"); return result; };
    expect(await f.read({ ...f.a.store, pull })).toEqual(unread({ reason: "pull-mismatch", detail: expect.stringContaining("upstream") }));
  });

  it("names a conflict the pull filed on this Errand's log, and the conflict itself once the notice is gone", async () => {
    const f = await shared(), put = async (store: Store, text: string): Promise<void> => {
      const held = await f.held(store);
      success(await store.write({ action: "put", reference: f.log, expected: held?.version ?? null, content: text, provenance }));
    };
    await put(f.a.store, errandLog([ENDING, ending]));
    await f.sync();
    await put(f.a.store, errandLog([ENDING, { ...ending, clone: OTHER_CLONE }]));
    await put(f.b.store, errandLog([ENDING, { ...ending, clone: "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a" }]));
    success(await f.b.store.push());
    expect(await f.read()).toEqual(unread({ reason: "pull-notice" }));
    expect(read(await f.read()).observed.expected?.conflicts).toHaveLength(1);
  });

  it("goes on past a notice that clearly names another item, and writes it where the command reports", async () => {
    const f = await shared();
    const pull = pulled({ kind: "rule-broken", reference: other, rule: "meta.shape", ...explained });
    expect(read(await f.read({ ...f.a.store, pull: async () => ({ status: "ok", result: { states: [], pulls: [pull] } }) }))).toMatchObject({ status: "read" });
    expect(f.notices).toEqual(["It went wrong. Put it right. arc status"]);
  });

  it("names an Errand this clone's store does not hold", async () => {
    const f = await shared();
    expect(await f.read(undefined, { ...errand, claimId: "cd".repeat(16) })).toEqual(unread({ reason: "log-unread", repair: expect.any(String) }));
  });
});
