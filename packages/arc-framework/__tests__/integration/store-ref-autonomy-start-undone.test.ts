/** a start from an approved entry that fails after its claim and is undone: its run ends in the write that returns the entry, and the person is told to approve it again */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ENTRIES, withEntry } from "../fixtures/autonomy-log.js";
import { entry } from "../helpers/inbox-harness.js";
import { approvedStarts, fromInbox, SLUG, type ApprovedStarts, type Client } from "../helpers/store/approved-starts.js";
import { inboxOf, ONE, personalInbox, standingOf, THREE, TWO } from "../helpers/store/queued-entries.js";
import { configure, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { recordReferences } from "../../src/lib/store/index.js";

/** what an undone start writes as it returns an entry of the person's own inbox, whether or not it had an approval */
const RETURNED = ["personal/inbox", "personal/routing-receipt", "work-item/description", "work-item/record"];

/** what another session does meanwhile: once the claim has landed, or just before the write that undoes it */
interface Rivals { readonly claimed?: () => Promise<unknown>; readonly undoing?: () => Promise<unknown> }
/** open from the first entry while the new branch can't be made, so that the open undoes its claim */
async function openThatFails(s: ApprovedStarts, client: Client, { claimed: afterClaim, undoing }: Rivals = {}) {
  const { store, root } = client, batch = store.batch.bind(store), written: string[][] = [];
  let lock: string | null = null, rival = undoing;
  const watched = vi.spyOn(store, "batch").mockImplementation(async input => {
    if (lock !== null && rival !== undefined) {
      const change = rival;
      rival = undefined;
      await change();
    }
    written.push(input.writes.map(({ reference }) => reference.kind).sort());
    const landed = await batch(input), claimed = input.writes.find(({ reference, expected }) => reference.kind === "work-item/record" && expected === null);
    if (claimed?.action !== "put") return landed;
    lock = join(root, ".git/refs/heads", `${claimed.links?.branches?.[0]?.ref ?? ""}.lock`);
    await mkdir(dirname(lock), { recursive: true });
    await writeFile(lock, "");
    await afterClaim?.();
    return landed;
  });
  const reads = vi.spyOn(store, "readMany");
  const result = await s.errand(client, "open", { fromInbox: fromInbox(ONE) });
  const runReads = reads.mock.calls.filter(([{ references }]) => references.some(({ kind }) => kind === "work-item/autonomy-log")).length;
  watched.mockRestore(); reads.mockRestore();
  if (lock !== null) await rm(lock);
  return { result, undo: written.at(-1), runReads, told: result.recommendedPromptText };
}
const AGAIN = `arc autonomy set merge-ready --entries ${ONE}`;

describe("a start that is undone", { timeout: TWO_CLONES_MS }, () => {
  it("ends the run it brought along and closes its log in the write that returns the entry, which has no approval then", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    const { result, undo } = await openThatFails(s, a);
    expect(result).toMatchObject({ outcome: "error", entryRecovery: { disposition: "returned" } });
    expect(undo).toEqual([...RETURNED, "work-item/autonomy-grant", "work-item/autonomy-log"].sort());
    const entries = await s.logged(a);
    expect(entries).toMatchObject([{ kind: "given", grant: given?.id }, { type: "change", kind: "ended", grant: given?.id, verb: "arc errand open", reason: "The Errand's start was undone." }, { type: "close", end: "rolled-back" }]);
    expect((await s.standing(a)).records.grant).toMatchObject({ status: "whole", grant: { id: given?.id, generation: entries[1]?.id } });
    expect(await s.inboxIds(a)).toContain(ONE);
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
  });
  it("says that the approval is gone and how to give it again, and a start brings that one along", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const { told } = await openThatFails(s, a);
    expect(told).toContain("queue it again with arc errand queue set");
    expect(told).toContain(`The approval it had ended with the start that was undone.`);
    expect(told).toContain(AGAIN);
    expect(told).not.toContain("The Errand has the grant");
    await s.queue(a, ONE, TWO, THREE);
    const [again] = await s.approve(a, ONE);
    await s.start(a, ONE);
    expect(await s.standing(a)).toMatchObject({ state: "in-force", records: { grant: { grant: { id: again?.id } } } });
  });
  it("leaves no grant for the same start run again", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await openThatFails(s, a);
    expect(await s.start(a, ONE)).not.toHaveProperty("approval");
    expect(await s.standing(a)).toMatchObject({ state: "none", because: "no-record" });
  });
  it("says the same of an approval that was not used, and names the setting where that forbids another", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE, TWO);
    await put(a.store, personalInbox, inboxOf(entry(ONE, "Tidy imports", "Imports repeat.")));
    const changed = await openThatFails(s, a);
    expect(changed.told).toContain(AGAIN);
    expect(changed.undo).toEqual(RETURNED);
    await s.queue(a, ONE, TWO, THREE);
    await s.approve(a, ONE);
    await configure(a.root, { "autonomy.ceiling": "task" });
    const { told } = await openThatFails(s, a);
    expect(told).toContain("This project's autonomy.ceiling is task");
    expect(told).not.toContain(AGAIN);
  });
  it("writes what it always wrote where the entry had no approval, after one read of the run's records, and says nothing of one", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    const { result, undo, runReads, told } = await openThatFails(s, a);
    expect(result).toMatchObject({ outcome: "error", entryRecovery: { disposition: "returned" } });
    expect(undo).toEqual(RETURNED);
    expect(runReads).toBe(1);
    expect(told).not.toContain("approval");
  });
  it("ends the run over what its log holds by then, where an entry reaches it just before, and gives a concern that no ask has shown", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const { undo, told } = await openThatFails(s, a, { undoing: async () => {
      const log = recordReferences["work-item/autonomy-log"](await s.ownerOf(a)), { content } = success(await a.store.read({ reference: log }));
      await put(a.store, log, withEntry(content, "aaaaaaaa", ENTRIES.concern));
    } });
    expect(undo).toEqual([...RETURNED, "work-item/autonomy-grant", "work-item/autonomy-log"].sort());
    expect(await s.logged(a)).toMatchObject([{ kind: "given" }, { id: "aaaaaaaa" }, { kind: "ended" }, { type: "close", end: "rolled-back" }]);
    expect(told).toContain(AGAIN);
    expect(told).toContain(`- **${ENTRIES.concern.text}**`);
  });
  it("is not held up by a grant that only a newer build can read, and says that it was left as it is", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const { result, undo, told } = await openThatFails(s, a, { claimed: async () => put(newerBuild(a), recordReferences["work-item/autonomy-grant"](await s.ownerOf(a)), newerGrant(3)) });
    expect(result).toMatchObject({ outcome: "error", entryRecovery: { disposition: "returned" } });
    expect(undo).toEqual(RETURNED);
    expect(told).toContain(AGAIN);
    expect(told).toContain(`This version of ARC can't read the autonomy grant of ${SLUG}, so the grant and its log were left as they are.`);
    expect(await s.inboxIds(a)).toContain(ONE);
  });
  it("keeps its grant with its claim where the entry can't go back", async () => {
    const s = await approvedStarts(), { h: { a } } = s, [given] = await s.approve(a, ONE);
    // another entry has taken the ID by then
    const { result, told } = await openThatFails(s, a, { claimed: () => put(a.store, personalInbox, inboxOf()) });
    expect(result).toMatchObject({ outcome: "error", entryRecovery: { disposition: "retained", returnRefusal: { reason: "id-clash" } } });
    expect(told).toContain(`The Errand has the grant that entry ${ONE} was approved with`);
    expect(await s.logged(a)).toHaveLength(1);
    expect(await s.standing(a)).toMatchObject({ state: "in-force", records: { grant: { grant: { id: given?.id } } } });
  });
});
