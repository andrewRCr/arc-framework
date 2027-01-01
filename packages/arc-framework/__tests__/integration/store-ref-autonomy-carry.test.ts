/** an Errand left in one real clone and resumed in another, which takes its grant along, and never waits for it */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { BRANCH, CLAIM, errandToRaise, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { CLONE_IDS, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { planGrantCarry } from "../../src/lib/autonomy/carry.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { leaveOrdinaryErrandAtRuntime } from "../../src/lib/errand/leave-runtime.js";
import { openOrdinaryErrandAtRuntime } from "../../src/lib/errand/open-runtime.js";
import { createExecaGitExecInput } from "../../src/lib/git/process-executor.js";
import { readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import type { Store } from "../../src/lib/store/index.js";
import type { BatchInput } from "../../src/lib/store/write.js";

/** an Errand that runs under a grant in the first of two clones, with its branch pushed, and real opens and leaves in both */
async function errandToLeave() {
  const errand = await errandToRaise(), { h } = errand;
  for (const { root, exec } of [h.a, h.b]) {
    await mkdir(join(root, ".git/info"), { recursive: true });
    await writeFile(join(root, ".git/info/exclude"), ".arc/\n");
    await exec("git", ["branch", "--set-upstream-to", "origin/main", "main"]);
  }
  // the second clone has not opened the Errand
  await h.b.exec("git", ["checkout", "-q", "main"]);
  await h.b.exec("git", ["branch", "-q", "-D", BRANCH]);
  await rm(join(h.b.root, ".arc/system/.internal"), { recursive: true });
  // each change to the Errand's record has to be later than the last
  let minute = 0;
  const later = (): string => new Date(Date.UTC(2026, 11, 24, 13, minute++)).toISOString();
  const runtime = ({ root, exec, store }: Client) => ({ cwd: root, slug: "tidy-imports", store, identity: "andrew", exec, execInput: createExecaGitExecInput(), protection: "full" as const, base: "main" });
  const open = (client: Client, store = client.store) => openOrdinaryErrandAtRuntime({ ...runtime(client), store, inbox: null, syncBase: false, createdAt: later(),
    locationTemplate: join(client.root, "../{name}"), repo: "repo", postCreateScript: "", registeredHarnessDirs: "" });
  const leave = async (client: Client): Promise<void> => {
    const left = await leaveOrdinaryErrandAtRuntime({ ...runtime(client), state: "paused", updatedAt: later(),
      readFrame: () => runDerivedLocusStateProbe({ cwd: client.root, store: client.store, identity: "andrew", baseBranch: "main", exec: client.exec }) });
    if (left.outcome !== "applied") throw new Error(JSON.stringify(left));
  };
  const commitAndPush = async ({ exec }: Client, subject: string): Promise<void> => {
    await exec("git", ["commit", "-q", "--allow-empty", "-m", subject]);
    await exec("git", ["push", "-q", "origin", BRANCH]);
  };
  /** bring the branch that one clone pushed to the other, as a local branch of the same name */
  const fetchBranch = ({ exec }: Client) => exec("git", ["fetch", "-q", "origin", `${BRANCH}:${BRANCH}`]);
  await errand.share();
  const { grant } = await errand.give(h.a);
  await commitAndPush(h.a, "Sort each import");
  return { ...errand, given: grant, open, leave, commitAndPush, fetchBranch };
}
type ErrandToLeave = Awaited<ReturnType<typeof errandToLeave>>;

/** whether a batch writes the Errand's record, as a resume's does */
const resumes = ({ writes }: BatchInput): boolean => writes.some(({ reference }) => reference.kind === "work-item/record");

/** the kinds of record that each batch of a store wrote, while `run` ran */
async function batchesDuring({ store }: Client, run: () => Promise<unknown>): Promise<string[][]> {
  const batch = vi.spyOn(store, "batch");
  try { await run(); return batch.mock.calls.map(([{ writes }]) => writes.map(({ reference }) => reference.kind)); }
  finally { batch.mockRestore(); }
}
/** what an open says to the session, where it went ahead */
function saidBy(result: Awaited<ReturnType<ErrandToLeave["open"]>>): string {
  if (result.outcome !== "applied") throw new Error(JSON.stringify(result));
  return result.recommendedPromptText;
}
const moves = async (errand: ErrandToRaise, client: Client) => (await errand.entries(client)).filter(entry => entry.type === "change" && entry.kind === "moved");

describe("an Errand left in one clone and resumed in the other", { timeout: TWO_CLONES_MS }, () => {
  it("takes its grant along in the resume's own batch, with the whole log and the stop still owed", async () => {
    const errand = await errandToLeave(), { h: { a, b }, given } = errand;
    await errand.add(a, "aaaaaaaa", ENTRIES.breakOut);
    await errand.leave(a);
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    let said = "";
    expect(await batchesDuring(b, async () => { said = saidBy(await errand.open(b)); })).toEqual([["work-item/record", "work-item/autonomy-grant", "work-item/autonomy-log"]]);
    const entries = await errand.entries(b), moved = entries.at(-1);
    expect(entries).toMatchObject([{ kind: "given" }, { id: "aaaaaaaa" }, { type: "change", kind: "moved", grant: given.id, clone: CLONE_IDS[1], verb: "arc errand open" }]);
    expect(said).toContain(`Its run is in this clone now, and no longer in the clone ${CLONE_IDS[0]}.`);
    // the same grant goes on, and releases nothing in the clone that left
    expect(await errand.standing(b)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: true }, release: { generation: moved?.id },
      records: { grant: { grant: { ...given, clone: CLONE_IDS[1], generation: moved?.id } } }, owed: { unansweredStops: [{ id: "aaaaaaaa" }], endedGrants: [] } });
    await errand.sync(b, a);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: false }, release: null });
  });
  it("keeps a suspension with the grant it takes along", async () => {
    const errand = await errandToLeave(), { h: { a, b }, given } = errand;
    await errand.add(a, "aaaaaaaa", { ...ENTRIES.suspended, grant: given.id, coordinates: ["ceiling"] });
    await errand.leave(a);
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    saidBy(await errand.open(b));
    expect(await errand.standing(b)).toMatchObject({ state: "suspended", changed: [], logged: [{ id: "aaaaaaaa" }], run: { here: true } });
  });
  it("takes its grant along from a clone that never left it, where the other one opened it, left it and opened it again", async () => {
    const errand = await errandToLeave(), { h: { a, b } } = errand;
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    saidBy(await errand.open(b));
    expect(await errand.standing(b)).toMatchObject({ run: { clone: CLONE_IDS[0], here: false }, release: null });
    await errand.leave(b);
    // no record says which clone left it, so this reads as a leave by the clone that runs it
    expect(saidBy(await errand.open(b))).toContain(`Its run is in this clone now, and no longer in the clone ${CLONE_IDS[0]}.`);
    expect(await moves(errand, b)).toMatchObject([{ clone: CLONE_IDS[1], reason: expect.stringContaining(CLONE_IDS[0]) }]);
    expect(await errand.standing(b)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: true } });
  });
  it("writes the Errand's record alone where the grant names this clone already", async () => {
    const errand = await errandToLeave(), { h: { a } } = errand;
    await errand.leave(a);
    const before = await errand.stored(a);
    let said = "";
    expect(await batchesDuring(a, async () => { said = saidBy(await errand.open(a)); })).toEqual([["work-item/record"]]);
    expect(await errand.stored(a)).toEqual(before);
    expect(said).not.toMatch(/its run|autonomy grant/iu);
  });
  it.each<[what: string, setup: (errand: ErrandToLeave) => Promise<unknown>]>([
    ["has ended", ({ end, h: { a } }) => end(a)],
    ["was given for another claim", async ({ grant, given, h: { a } }) => put(a.store, grant, JSON.stringify({ ...given, subject: { ...given.subject, claimId: "cd".repeat(16) } }))],
  ])("writes the Errand's record alone where the grant %s", async (_what, setup) => {
    const errand = await errandToLeave(), { h: { a, b } } = errand;
    await setup(errand);
    await errand.leave(a);
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    const before = await errand.stored(b);
    expect(await batchesDuring(b, async () => saidBy(await errand.open(b)))).toEqual([["work-item/record"]]);
    expect(await errand.stored(b)).toEqual(before);
  });
  it.each<[what: string, setup: (errand: ErrandToLeave) => Promise<unknown>, said: RegExp]>([
    ["a newer build wrote the grant", ({ grant, h: { a } }) => put(newerBuild(a), grant, newerGrant(3)), /autonomy grant was left as it is, since this version of ARC can't read it.*update this checkout's ARC CLI/u],
    ["two versions of the grant stand", async ({ grant, h: { a, b }, given, sync }) => {
      await sync(a, b);
      for (const [client, generation] of [[a, "aaaaaaaa"], [b, "bbbbbbbb"]] as const) await put(client.store, grant, JSON.stringify({ ...given, generation }));
      await sync(a, b);
    }, /autonomy grant was left as it is, since two versions of it stand.*arc autonomy set task/u],
    ["the log holds an entry of a newer build", async ({ h: { a }, log, stored }) => put(a.store, log, `${(await stored(a))[1]?.content ?? ""}\n${strangeEntry("ffffffff", "{}")}`),
      /autonomy grant was left as it is, since its log holds an entry that this version of ARC does not know.*update this checkout's ARC CLI/u],
  ])("goes ahead where %s, leaves both records as they are, and says so", async (_what, setup, expected) => {
    const errand = await errandToLeave(), { h: { a, b } } = errand;
    await setup(errand);
    await errand.leave(a);
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    const before = await errand.stored(b);
    let said = "";
    expect(await batchesDuring(b, async () => { said = saidBy(await errand.open(b)); })).toEqual([["work-item/record"]]);
    expect(said).toMatch(expected);
    expect(await errand.stored(b)).toEqual(before);
    expect(await readWorktreeMarker(b.root)).toMatchObject({ kind: "present", marker: { createdFor: { kind: "errand", claimId: CLAIM } } });
  });
  it("is never kept from its checkout by a fault in the records, which the note names in part", async () => {
    const { h: { a }, owner, drawing } = await errandToLeave();
    const ask = (read: Store["read"]) => planGrantCarry({ store: { read }, owner, claimId: CLAIM, checkoutRoot: a.root, identity: "andrew", verb: "arc errand open", ...drawing });
    const thrown = await ask(async () => Promise.reject(new Error(`The disk failed. ${"x".repeat(5_000)}`)));
    expect(thrown).toMatchObject({ plan: null, note: expect.stringContaining("left as it is, since it could not be taken along: The disk failed.") });
    expect(thrown.note?.length).toBeLessThan(500);
    const refused = await ask(async ({ reference }) => Promise.resolve({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference, rule: "test", condition: "Damaged.", remedy: { text: "Repair it." } } }));
    expect(refused).toMatchObject({ plan: null, note: expect.stringContaining("its records could not be read") });
  });
  it("is re-entered without leaving as it is today, and the grant stays where it was", async () => {
    const errand = await errandToLeave(), { h: { a, b } } = errand;
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    const before = await errand.stored(b);
    expect(await batchesDuring(b, async () => saidBy(await errand.open(b)))).toEqual([]);
    expect(await errand.stored(b)).toEqual(before);
    expect(await errand.raise(b)).toMatchObject({ outcome: "refused", reason: "other-clone" });
    expect(await errand.give(b, { move: true })).toMatchObject({ movedFrom: CLONE_IDS[0], grant: { clone: CLONE_IDS[1] } });
  });
});

describe("a resume that fails once its batch has landed", { timeout: TWO_CLONES_MS }, () => {
  /** resume in the second clone with a checkout that Git can't write, so that the resume is undone */
  async function failedResume() {
    const errand = await errandToLeave(), { h: { a, b } } = errand, lock = join(b.root, ".git/index.lock");
    await errand.leave(a);
    await errand.sync(a, b);
    await errand.fetchBranch(b);
    const batch = b.store.batch.bind(b.store), spy = vi.spyOn(b.store, "batch").mockImplementation(async input => {
      const written = await batch(input);
      if (resumes(input) && spy.mock.calls.length === 1) await writeFile(lock, "Fixture lock\n");
      return written;
    });
    const failed = await errand.open(b);
    spy.mockRestore();
    await rm(lock);
    expect(failed).toMatchObject({ outcome: "error" });
    expect(success(await b.store.read({ reference: errand.primary })).content).toContain("\"state\":\"paused\"");
    return errand;
  }
  it("is undone for the Errand alone: the grant stands, and names the clone that tried", async () => {
    const errand = await failedResume(), { h: { b }, given } = errand;
    expect(await errand.standing(b)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[1], here: true }, records: { grant: { grant: { id: given.id } } }, owed: { endedGrants: [] } });
    expect(await moves(errand, b)).toHaveLength(1);
  });
  it("goes on with the next resume in that clone, which has nothing left to write for the grant", async () => {
    const errand = await failedResume(), { h: { b } } = errand;
    expect(await batchesDuring(b, async () => saidBy(await errand.open(b)))).toEqual([["work-item/record"]]);
    expect(await errand.standing(b)).toMatchObject({ state: "in-force", run: { here: true } });
  });
  it("goes on with the next resume in the other clone, which takes the grant back", async () => {
    const errand = await failedResume(), { h: { a, b }, given } = errand;
    await errand.sync(b, a);
    expect(await batchesDuring(a, async () => saidBy(await errand.open(a)))).toEqual([["work-item/record", "work-item/autonomy-grant", "work-item/autonomy-log"]]);
    expect(await moves(errand, a)).toMatchObject([{ clone: CLONE_IDS[1] }, { clone: CLONE_IDS[0] }]);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[0], here: true }, records: { grant: { grant: { id: given.id } } } });
  });
});

it("takes the grant along over what the log holds by then, where an entry reaches it just before the batch", { timeout: TWO_CLONES_MS }, async () => {
  const errand = await errandToLeave(), { h: { a, b } } = errand;
  await errand.leave(a);
  await errand.sync(a, b);
  await errand.fetchBranch(b);
  const batch = b.store.batch.bind(b.store);
  let late = true;
  vi.spyOn(b.store, "batch").mockImplementation(async input => {
    if (late && resumes(input)) { late = false; await errand.add(b, "aaaaaaaa", ENTRIES.breakOut); }
    return batch(input);
  });
  saidBy(await errand.open(b));
  expect(late).toBe(false);
  expect((await errand.entries(b)).map(entry => "kind" in entry ? entry.kind : entry.type)).toEqual(["given", "break-out", "moved"]);
  expect(await errand.standing(b)).toMatchObject({ run: { here: true }, owed: { unansweredStops: [{ id: "aaaaaaaa" }] } });
});
