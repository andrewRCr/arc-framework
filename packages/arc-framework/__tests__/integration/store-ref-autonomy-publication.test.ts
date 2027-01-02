/** the change request of a run in real clones: kept as the grant's own with nothing else of it changed, and what suspends the grant where the host shows another */
import { describe, expect, it } from "vitest";
import { ENTRIES } from "../fixtures/autonomy-log.js";
import { BRANCH, GIVEN, hearing, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { CLONE_IDS, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { keepChangeRequest, suspendByPublication } from "../../src/lib/autonomy/publication.js";
import { resumeErrandGrant } from "../../src/lib/autonomy/resume.js";
import { readErrandInHand } from "../../src/lib/autonomy/errand-in-hand.js";
import { runStoreConflict, type StoreConflictInput } from "../../src/lib/store/index.js";
import type { AutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import type { ChangeRequestCandidate, ChangeRequestResolveResult } from "../../src/scripts/review-gate/change-request.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { checkPublication, type RunPublication } from "../../src/scripts/review-gate/runtime/publish-act.js";

const FIRST = "11111111", VERB = "arc review change-request open", REASON = "Pull request #7 is from a fork.";
const named = (grant: AutonomyGrant, changeRequest: number): AutonomyGrant =>
  ({ ...grant, coordinates: { ...grant.coordinates, publication: { ...grant.coordinates.publication, changeRequest } } });
const pull = (number: number): ChangeRequestCandidate => ({ number, url: `https://github.com/example/project/pull/${number}`, state: "OPEN", baseRefName: "main", headRefName: BRANCH, headRefOid: "a".repeat(40) });
const grantIn = async (errand: RunErrand, { store }: Client) => JSON.parse(success(await store.read({ reference: errand.grant })).content) as AutonomyGrant;

describe("the change request that a run opened", () => {
  it("goes into the grant, whose ID and generation stay and whose log takes no entry, so the same run goes on", async () => {
    const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a), log = await errand.text(a), wrote = watchBatches(a.store);
    expect(await keepChangeRequest(errand.input(a), { grant: grant.id, changeRequest: 42 })).toEqual({ outcome: "kept" });
    expect(wrote()).toHaveLength(1);
    expect(await grantIn(errand, a)).toEqual(named(grant, 42));
    expect(await errand.text(a)).toBe(log);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: GIVEN } });
    // one that it names already is left as it is
    expect(await keepChangeRequest(errand.input(a), { grant: grant.id, changeRequest: 42 })).toEqual({ outcome: "kept" });
    expect(wrote()).toHaveLength(1);
  });

  it("is kept after a change that another command made first, also where that suspended the grant", async () => {
    const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a);
    const store = hearing(a.store, () => errand.add(a, FIRST, { ...ENTRIES.suspended, grant: grant.id, coordinates: ["publication"] }));
    expect(await keepChangeRequest(errand.input(a, { store }), { grant: grant.id, changeRequest: 42 })).toEqual({ outcome: "kept" });
    expect(await grantIn(errand, a)).toEqual(named(grant, 42));
    expect((await errand.entriesOf(a)).map(({ id }) => id)).toContain(FIRST);
  });

  it("is named by no grant that has ended, and by no other one that was given since", async () => {
    const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a);
    expect(await keepChangeRequest(errand.input(a), { grant: "0f0f0f0f", changeRequest: 42 })).toEqual({ outcome: "ended" });
    await errand.add(a, FIRST, { ...ENTRIES.ended, grant: grant.id });
    const before = await errand.stored(a);
    expect(await keepChangeRequest(errand.input(a), { grant: grant.id, changeRequest: 42 })).toEqual({ outcome: "ended" });
    expect(await errand.stored(a)).toEqual(before);
  });

  it("is not written over two versions of the grant, and is kept once those are settled", { timeout: TWO_CLONES_MS }, async () => {
    const errand = await runErrand(), { h: { a, b } } = errand, grant = await errand.give(a);
    await errand.sync();
    await errand.give(a, { passCeiling: 3, generation: "00000002" });
    await errand.give(b, { passCeiling: 4, generation: "00000003" });
    await errand.sync();
    const before = await errand.stored(a);
    expect(await keepChangeRequest(errand.input(a), { grant: grant.id, changeRequest: 42 })).toMatchObject({ outcome: "refused", reason: "in-conflict", remedy: { text: expect.stringContaining("arc autonomy set merge-ready") } });
    expect(await errand.stored(a)).toEqual(before);
    const { conflicts: [conflict] } = success(await a.store.read({ reference: errand.grant }));
    if (conflict?.owner.type !== "work-item" || conflict.owner.uid === undefined) throw new Error("The sync brought no conflict");
    success(await runStoreConflict(a.ports, { uid: conflict.owner.uid, kind: conflict.kind as StoreConflictInput["kind"], id: String(conflict.key), discard: true }));
    expect(await keepChangeRequest(errand.input(a), { grant: grant.id, changeRequest: 42 })).toEqual({ outcome: "kept" });
  });
});

describe("a command that publishes", () => {
  /** let one command check the publication, as the review gate opens the store for it, and take it from there */
  async function publishIn(errand: RunErrand, client: Client, steps: (run: RunPublication) => Promise<void>): Promise<void> {
    await client.exec("git", ["config", "arc.pushInterlock", "on-workflow"]);
    const reads = new ReviewCommandReads(client.exec).forCheckout(client.root), target = { repository: "example/project", base: "main", head: errand.head };
    try {
      const run = await checkPublication({ cwd: client.root, exec: reads.exec, store: reads.store, reads, workItem: errand.owner }, target, GIVEN);
      if (run === null) throw new Error("No run releases the publication");
      await steps(run);
    } finally { await reads.close(); }
  }

  it("suspends the grant for what the host shows also where another session logged something while the host was asked", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand, resolution: ChangeRequestResolveResult = { schemaVersion: 1, mode: "review-change-request-resolve", state: "ambiguous", nextAction: "stop", candidates: [pull(7)],
      targetRef: { repository: "example/project", headRef: BRANCH, headSha: head } };
    await errand.give(a);
    await publishIn(errand, a, async run => {
      await errand.add(a, FIRST, ENTRIES.stall);
      await expect(run.compare({ resolution, others: [pull(7)] })).rejects.toMatchObject({ diagnostics: [{ code: "autonomy-grant-suspended" }], remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } });
    });
    const entries = await errand.entriesOf(a);
    expect(entries.map(({ id }) => id)).toContain(FIRST);
    expect(entries.filter(({ type }) => type === "change")).toMatchObject([{ kind: "given" }, { kind: "suspended", coordinates: ["publication"], reason: expect.stringContaining("#7") }]);
  });

  it("keeps the request it opened after another session logged something while the host was asked, and logs the act once", async () => {
    const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a);
    await publishIn(errand, a, async run => {
      await run.enter();
      await errand.add(a, FIRST, ENTRIES.stall);
      await run.keep(pull(42));
      await run.keep(pull(42));
    });
    expect(await grantIn(errand, a)).toEqual(named(grant, 42));
    expect((await errand.entriesOf(a)).map(entry => entry.type === "act" ? entry.kind : entry.id)).toEqual(expect.arrayContaining([GIVEN, FIRST, "publish"]));
    expect((await errand.entriesOf(a)).filter(({ type }) => type === "act")).toHaveLength(1);
  });
});

describe("a change request that is not the grant's", () => {
  it("suspends the grant by where it publishes, and a person's word lets the same run go on", async () => {
    const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a), before = await grantIn(errand, a);
    const suspended = await suspendByPublication(errand.input(a), { grant: grant.id, verb: VERB, reason: REASON }), entry = (await errand.entriesOf(a)).at(-1);
    expect(suspended).toEqual({ outcome: "suspended", entry: entry?.id });
    expect(entry).toMatchObject({ type: "change", kind: "suspended", grant: grant.id, verb: VERB, reason: REASON, coordinates: ["publication"] });
    expect(await grantIn(errand, a)).toEqual(before);
    const standing = await errand.standing(a), held = await readErrandInHand(errand.input(a));
    expect(standing).toMatchObject({ state: "suspended", changed: [], logged: [{ id: entry?.id }], release: null });
    if (held.status !== "held") throw new Error("The checkout holds no Errand");
    expect(await resumeErrandGrant({ errand: held, standing }, { text: "That one is closed.", changedDirection: false, surprise: null }, { ...errand.input(a), verb: "arc autonomy set merge-ready" })).toMatchObject({ outcome: "resumed" });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force" });
  });

  it("suspends nothing where the grant has ended or runs in another clone, and writes nothing then", async () => {
    const errand = await runErrand(), { h: { a } } = errand, found = { verb: VERB, reason: REASON };
    const elsewhere = await errand.give(a, { clone: CLONE_IDS[1] }), one = await errand.stored(a);
    expect(await suspendByPublication(errand.input(a), { ...found, grant: elsewhere.id })).toMatchObject({ outcome: "refused", reason: "other-clone" });
    expect(await errand.stored(a)).toEqual(one);
    const grant = await errand.give(a, { generation: "00000002" });
    await errand.add(a, FIRST, { ...ENTRIES.ended, grant: grant.id });
    const two = await errand.stored(a);
    expect(await suspendByPublication(errand.input(a), { ...found, grant: grant.id })).toMatchObject({ outcome: "refused", reason: "records-changed" });
    expect(await errand.stored(a)).toEqual(two);
  });
});
