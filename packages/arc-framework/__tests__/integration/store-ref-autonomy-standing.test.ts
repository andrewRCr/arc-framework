/** the one answer about a grant, read from real clones: both sides of a sync agree on it, each thing it compares is read
 * from where the clone keeps it, and an Errand with no grant pays for finding none */
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerTo, ENTRIES, withEntry } from "../fixtures/autonomy-log.js";
import { wholeGrant } from "../fixtures/autonomy-grant.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";
import { descriptionOf, errandRecord, newerBuild, newerGrant, put, sharedErrand } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { readAutonomyStanding, type ReadAutonomyStanding } from "../../src/lib/autonomy/read-standing.js";
import type { AutonomyCoordinate } from "../../src/lib/autonomy/terms.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { parseEntryList, recordReferences, runStoreConflict, type RecordReference, type Store, type StoreConflictInput } from "../../src/lib/store/index.js";
import { writeAutonomyGrant, type AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import type { AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { machineIdPath } from "../../src/lib/store/machine-id.js";

type Client = RefSyncFixture["a"];
const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;
const INTENT = "Sort the imports.", ADDRESS = "https://github.com/example/project.git";
const CLONE_IDS = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"] as const;
const SETTINGS = { "branch.base": "main", "branch.protection": "full", "review.standard_sources": "[delegated-agent]", "autonomy.ceiling": "merge-ready" };

const configPath = (root: string): string => join(root, ".arc/system/arc-config.yml");
async function configure(root: string, changes: Record<string, string> = {}): Promise<void> {
  await mkdir(dirname(configPath(root)), { recursive: true });
  await writeFile(configPath(root), Object.entries({ ...SETTINGS, ...changes }).map(([key, value]) => `${key}: ${value}\n`).join(""));
}
const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
const machineIdFile = (root: string, identity = "andrew"): string => machineIdPath(join(root, ".git"), identity);
async function giveId(root: string, id: string, identity?: string): Promise<void> {
  await mkdir(dirname(machineIdFile(root, identity)), { recursive: true });
  await writeFile(machineIdFile(root, identity), id);
}

/** an Errand two configured clones share, each with an ID of its own, and the grant that the first could be given for it */
async function standingErrand() {
  const shared = await sharedErrand(), { h, owner, description } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  for (const [index, { root, exec }] of [h.a, h.b].entries()) {
    await configure(root);
    await giveId(root, CLONE_IDS[index] ?? "");
    // the address is a host's, and Git takes it to the local origin
    await exec("git", ["config", "remote.origin.url", ADDRESS]);
    await exec("git", ["config", `url.${h.origin}.insteadOf`, ADDRESS]);
  }
  const parsed = parseEntryList(success(await h.a.store.read({ reference: description })).content, "work-item/description");
  const entry = parsed.success ? parsed.data.entries[0] : undefined;
  if (entry?.id === undefined) throw new Error("The description has no entry");
  const given = (changes: Record<string, unknown> = {}): AutonomyGrant => wholeGrant({ source: null, clone: CLONE_IDS[0], coordinates: { owner: "andrew",
    concern: { text: INTENT, description: [{ entry: entry.id, version: entry.version }] },
    publication: { repository: "example/project", baseBranch: "main", changeRequest: null }, reviewSources: ["delegated-agent"] }, ...changes });
  const ask = ({ root, exec, store }: Client, changes: Partial<Parameters<typeof readAutonomyStanding>[0]> = {}) =>
    readAutonomyStanding({ store, owner, checkoutRoot: root, exec, identity: "andrew", ...changes });
  const give = ({ store }: Client, changes?: Record<string, unknown>) => put(store, shared.grant, writeAutonomyGrant(given(changes)));
  const add = async ({ store }: Client, id: string, added: AutonomyEntry): Promise<void> => {
    const before = await store.read({ reference: log });
    await put(store, log, withEntry(before.status === "ok" ? before.result.content : null, id, added));
  };
  return { ...shared, log, given, ask, give, add };
}
type StandingErrand = Awaited<ReturnType<typeof standingErrand>>;

const readMany = (store: Store, input: { references: readonly RecordReference[] }): ReturnType<NonNullable<Store["readMany"]>> => {
  if (store.readMany === undefined) throw new Error("The store reads no batch");
  return store.readMany(input);
};

afterEach(() => { vi.unstubAllEnvs(); });

/** what an answer says apart from where it was asked */
const shared = (answer: ReadAutonomyStanding): object => ({ ...answer, run: answer.run?.clone ?? null, release: null });

describe.each([["first", 0], ["second", 1]] as const)("an Errand two clones sync, the %s one going first", (_order, leader) => {
  it("reads the same in both after each sync, and runs in the one its grant names", async () => {
    const errand = await standingErrand(), { h, give, add } = errand, clients = [h.a, h.b] as const;
    const [ahead, behind] = leader === 0 ? [h.a, h.b] : [h.b, h.a];
    await errand.share();
    /** take the leader's changes to the other clone first, then the other's back, and give the one answer both then read */
    const settle = async (): Promise<ReadAutonomyStanding> => {
      success(await ahead.store.push()); success(await behind.store.pull());
      success(await behind.store.push()); success(await ahead.store.pull());
      const [first, second] = [success(await errand.ask(h.a)), success(await errand.ask(h.b))];
      expect(shared(second)).toEqual(shared(first));
      expect([first, second].map(({ run }) => run?.here ?? null)).toEqual(CLONE_IDS.map(id => first.run === null ? null : id === first.run.clone));
      // whichever clone releases anything is the one that runs it
      for (const { run, release } of [first, second]) if (run?.here !== true) expect(release).toBeNull();
      return first;
    };

    await give(h.a);
    await add(h.a, FIRST, ENTRIES.given);
    expect(await settle()).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[0], here: true }, release: { generation: "2b3c4d5e" }, owed: { unansweredStops: [] } });

    // one clone changes the description while the other stops to ask
    const before = success(await h.b.store.read({ reference: errand.description })).content;
    await put(h.b.store, errand.description, descriptionOf("Sort the exports too."));
    await add(h.a, SECOND, ENTRIES.breakOut);
    expect(await settle()).toMatchObject({ state: "suspended", changed: ["concern"], logged: [], release: null, owed: { unansweredStops: [{ id: SECOND }] } });
    await put(h.b.store, errand.description, before);
    await add(h.b, THIRD, answerTo(SECOND));
    expect(await settle()).toMatchObject({ state: "in-force", owed: { unansweredStops: [] } });

    // each clone changes the grant before it hears of the other's change
    await give(h.a, { generation: "aaaaaaaa" });
    await give(h.b, { generation: "bbbbbbbb", clone: CLONE_IDS[1] });
    const clash = await settle();
    expect(clash).toMatchObject({ state: "in-conflict", release: null, remedy: { text: expect.stringContaining("arc autonomy set") } });
    const [conflict] = clash.records.grant.status === "none" ? [] : clash.records.grant.conflicts;
    if (conflict?.owner.type !== "work-item" || conflict.owner.uid === undefined) throw new Error("The sync filed no conflict");
    success(await runStoreConflict(behind.ports, { uid: conflict.owner.uid, kind: conflict.kind as StoreConflictInput["kind"], id: String(conflict.key), discard: true }));
    const settled = await settle();
    expect(settled).toMatchObject({ state: "in-force", run: { clone: clash.run?.clone } });
    const answers = await Promise.all(clients.map(async client => success(await errand.ask(client)).release));
    expect(answers.filter(release => release !== null)).toHaveLength(1);

    // a close moves the Errand's record to the archive under the same claim, and leaves its grant and its log
    await put(behind.store, errand.primary, errandRecord(INTENT), { kind: "completed", quarter: ArchiveQuarterSchema.parse("2027-q1") });
    expect(await settle()).toMatchObject({ state: "none", because: "claim-not-live", run: null, release: null, owed: { showsGrant: true },
      records: { grant: { status: "whole" } } });
  }, 60_000);
});

describe("what a clone compares with its grant", () => {
  it("is read from where the clone keeps each of them, and is no change once it is back as it was", async () => {
    const errand = await standingErrand(), { h: { a }, give, ask, primary, description } = errand;
    await give(a);
    const text = success(await a.store.read({ reference: description })).content, placement = { kind: "active" } as const;
    const record = (changes: Record<string, unknown>, intent = INTENT) => () => put(a.store, primary, errandRecord(intent, changes), placement);
    const awaiting = (changes: Record<string, string> = {}) => record({ state: "awaiting-merge", changeRequest: { repositoryRef: "example/project", hostRef: "github.com",
      baseRef: "main", headRef: "chore/tidy-imports", headSha: "e".repeat(40), ...changes } });
    const setting = (changes: Record<string, string>) => () => configure(a.root, changes);
    const address = (url: string) => () => a.exec("git", ["config", "remote.origin.url", url]);
    const linked = "### **Sort exports**\n\n- _Id:_ `6f7a8b9c`\n\nSort the exports.\n";
    const cases: [what: string, change: () => Promise<unknown>, changed: AutonomyCoordinate[]][] = [
      ["the record's owner", record({ owner: "sam" }), ["owner"]],
      ["the record's intent", record({}, "Sort the exports."), ["concern"]],
      ["an entry of the description", () => put(a.store, description, descriptionOf("Sort each import.")), ["concern"]],
      ["an entry added to the description", () => put(a.store, description, `${text}\n${linked}`), ["concern"]],
      ["the remote's repository", address("git@github.com:example/fork.git"), ["publication"]],
      ["a remote that names no repository", address("../elsewhere"), ["publication"]],
      ["no remote address at all", () => a.exec("git", ["config", "--unset", "remote.origin.url"]), ["publication"]],
      ["the same repository by another address", address("git@github.com:example/project.git"), []],
      ["the base branch setting", setting({ "branch.base": "release" }), ["publication"]],
      ["the change request the grant opened", awaiting(), []],
      ["that change request with a moved head", awaiting({ headSha: "f".repeat(40) }), []],
      ["a recorded change request into another base branch", awaiting({ baseRef: "release" }), ["publication"]],
      ["a recorded change request in another repository", awaiting({ repositoryRef: "example/fork" }), ["publication"]],
      ["the review sources setting", setting({ "review.standard_sources": "[delegated-agent, codex-pr]" }), ["review-sources"]],
      ["the ceiling", setting({ "autonomy.ceiling": "task" }), ["ceiling"]],
      ["a ceiling of no known level", setting({ "autonomy.ceiling": "everything" }), ["ceiling"]],
      ["the branch protection", setting({ "branch.protection": "partial" }), ["protection"]],
      ["how strict and how long a review is", setting({ "review.standard_max_passes": "9", "changeset.advisory_threshold_lines": "1" }), []],
      ["a moved head and a moved base", async () => {
        await a.exec("git", ["commit", "--allow-empty", "-m", "Move the base"]);
        await a.exec("git", ["checkout", "-b", "chore/tidy-imports"]);
        await a.exec("git", ["commit", "--allow-empty", "-m", "Move the head"]);
      }, []],
    ];
    for (const [what, change, changed] of cases) {
      await change();
      expect(success(await ask(a)), what).toMatchObject(changed.length === 0 ? { state: "in-force", release: { generation: "2b3c4d5e" } } : { state: "suspended", changed, release: null });
      await configure(a.root);
      await address(ADDRESS)();
      await put(a.store, description, text);
      await record({})();
      expect(success(await ask(a)), `${what}, put back`).toMatchObject({ state: "in-force" });
    }
  }, 60_000);
  it("is left out where only the project's configuration could say it and that can't be read, though the defaults differ from the grant", async () => {
    const errand = await standingErrand(), { h: { a }, give, given, ask } = errand, { coordinates } = given();
    await give(a, { coordinates: { ...coordinates, publication: { ...coordinates.publication, baseBranch: "release" }, reviewSources: ["codex-pr"] } });
    await configure(a.root, { "branch.base": "release", "review.standard_sources": "[codex-pr]" });
    expect(success(await ask(a))).toMatchObject({ state: "in-force" });
    await rm(configPath(a.root));
    await mkdir(configPath(a.root));
    expect(success(await ask(a))).toMatchObject({ state: "suspended", changed: ["ceiling", "protection"], release: null });
  });
  it("is not looked for once the log has ended the grant, nor for a grant that a newer build wrote", async () => {
    const errand = await standingErrand(), { h: { a }, give, ask, add, grant } = errand, reads: string[] = [];
    const exec = async (): Promise<never> => { reads.push("git"); throw new Error("Nothing was to be compared"); };
    await give(a);
    await add(a, FIRST, ENTRIES.ended);
    expect(success(await ask(a, { exec }))).toMatchObject({ state: "none", because: "ended" });
    await put(newerBuild(a), grant, newerGrant(3));
    expect(success(await ask(a, { exec }))).toMatchObject({ state: "unreadable", run: null, release: null });
    expect(reads).toEqual([]);
  });
  it("is given up on, and not taken for a change, where Git fails or the Errand's record is damaged", async () => {
    const errand = await standingErrand(), { h: { a }, give, ask, primary } = errand;
    await give(a);
    await expect(ask(a, { exec: async () => { throw Object.assign(new Error("Git stopped"), { exitCode: 128 }); } })).rejects.toThrow("Git stopped");
    // no store takes a damaged record, so this one damages it on its way out. without a batch read, each record is read on its own
    const store: Pick<Store, "read"> = { read: async input => { const read = await a.store.read(input);
      return read.status === "ok" && read.result.reference.kind === primary.kind ? { ...read, result: { ...read.result, content: "{}" } } : read; } };
    expect(await ask(a, { store })).toMatchObject({ status: "refused", refusal: { code: "record-malformed",
      condition: expect.stringContaining("tidy-imports") } });
  });
});

describe("the clone an answer is asked in", () => {
  it("is another one for another identity, is the same one in a linked worktree, and is given no ID where it has none", async () => {
    const errand = await standingErrand(), { h: { a, b }, give, ask } = errand, worktree = join(dirname(a.root), "worktree");
    await give(a);
    await errand.share();
    await giveId(a.root, "00000000-0000-4000-8000-00000000000c", "sam");
    await a.exec("git", ["worktree", "add", "--detach", worktree]);
    await configure(worktree);
    const runs = async (client: Client, changes?: Parameters<typeof ask>[1]) => { const { state, run, release } = success(await ask(client, changes)); return { state, here: run?.here, release }; };
    expect(await runs(a)).toEqual({ state: "in-force", here: true, release: { generation: "2b3c4d5e" } });
    expect(await runs(a, { checkoutRoot: worktree })).toEqual({ state: "in-force", here: true, release: { generation: "2b3c4d5e" } });
    const elsewhere = { state: "in-force", here: false, release: null };
    expect(await runs(a, { identity: "sam" })).toEqual(elsewhere);
    expect(await runs(a, { identity: null })).toEqual(elsewhere);
    const file = machineIdFile(b.root);
    await rm(file);
    expect(await runs(b)).toEqual(elsewhere);
    expect(await exists(file)).toBe(false);
  });
});

describe("what an answer costs", () => {
  const READ = "--no-lazy-fetch cat-file --batch";
  /** ask through a store that has read nothing yet, and give the Git processes that starts, each by its arguments, and whether a ref moved */
  async function cost({ h: { a }, ask }: StandingErrand, name: string, changes?: Parameters<StandingErrand["ask"]>[1]) {
    const trace = join(a.root, `${name}.json`), refs = async (): Promise<string> => (await a.exec("git", ["for-each-ref"])).stdout, before = await refs();
    vi.stubEnv("GIT_TRACE2_EVENT", trace);
    const answer = success(await ask(a, { store: createRefStore(a.ports), ...changes }));
    vi.unstubAllEnvs();
    const events = (await readFile(trace, "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line) as { event: string; argv?: string[] });
    return { answer, started: events.filter(({ event }) => event === "start").map(({ argv }) => argv?.slice(1).join(" ")), wrote: await refs() !== before };
  }
  it("is one read of its two records for an Errand with neither, and nothing else is looked at", async () => {
    const errand = await standingErrand(), asked: string[][] = [], store = createRefStore(errand.h.a.ports);
    const { answer, ...spent } = await cost(errand, "none", { checkoutRoot: join(errand.h.a.root, "no such checkout"),
      exec: async () => { throw new Error("The remote was read"); }, store: { read: async () => { throw new Error("A record was read on its own"); },
        readMany: async input => { asked.push(input.references.map(({ kind }) => kind)); return readMany(store, input); } } });
    expect(answer).toMatchObject({ state: "none", because: "no-record", records: { grant: { status: "none" }, log: null } });
    expect(asked).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    expect(spent).toEqual({ started: [READ], wrote: false });
  });
  it("is, for one with a grant, a second read of its records and a look at the remote's address", async () => {
    const errand = await standingErrand();
    await errand.give(errand.h.a);
    await errand.add(errand.h.a, FIRST, ENTRIES.given);
    const { answer, ...spent } = await cost(errand, "grant");
    expect(answer).toMatchObject({ state: "in-force", owed: { showsGrant: true } });
    expect(spent).toEqual({ started: [READ, READ, "config --get remote.origin.url"], wrote: false });
  });
});
