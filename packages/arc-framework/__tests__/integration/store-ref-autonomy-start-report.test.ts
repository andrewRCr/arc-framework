/** what a start from an approved entry tells the person and the session: in plain text, where the open stops after its claim, and under partial protection */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { approvedStarts, fromInbox, type ApprovedStarts, type Client } from "../helpers/store/approved-starts.js";
import { andrew, clash, inboxOf, ONE, openConflicts, personalInbox, standingOf, TWO, writtenTogether } from "../helpers/store/queued-entries.js";
import { configure, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { checkAutonomyAct } from "../../src/lib/autonomy/act-check.js";
import { noteOnRun } from "../../src/lib/autonomy/note.js";
import { AutonomyBreakOutRequestSchema } from "../../src/lib/autonomy/note-request.js";
import { resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";

const edit = ({ store }: Client) => put(store, personalInbox, inboxOf(entry(ONE, "Tidy imports", "Imports repeat.")));

describe("an open that prints for a person", { timeout: TWO_CLONES_MS }, () => {
  it("prints the report, the question and the advice as they are, each under the last", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await edit(a);
    const printed = await s.run(a, "open", { fromInbox: fromInbox(ONE) }), asked = await s.raise(a);
    if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
    const { confirmation: { id, text }, preflight } = asked, report = printed.indexOf(`**The approval of entry \`${ONE}\` was not used.**`);
    expect(report).toBeGreaterThan(printed.indexOf(`arc autonomy set merge-ready --confirm ${id}`));
    expect(printed.endsWith(`\n\n${text}\n\n---\n\n${preflight.text}\n`)).toBe(true);
    expect(printed.indexOf(`\n\n${text}\n\n`)).toBeGreaterThan(report);
  });
  it("prints no more than the open's own words where the grant came along", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    const printed = await s.run(a, "open", { fromInbox: fromInbox(ONE) });
    expect(printed).toContain(`The Errand has the grant that entry ${ONE} was approved with, for a run to the merge ask.`);
    expect(printed).not.toContain("**");
  });
});

describe("an open that stops after its claim and keeps it", { timeout: TWO_CLONES_MS }, () => {
  /** open from the first entry, with a marker appearing once the claim has landed */
  async function stoppedAfterClaim(s: ApprovedStarts, client: Client) {
    const { store, root } = client, marker = resolveWorktreeMarkerPath(root), batch = store.batch.bind(store);
    const claim = vi.spyOn(store, "batch").mockImplementation(async input => {
      const landed = await batch(input);
      await mkdir(dirname(marker), { recursive: true });
      await writeFile(marker, "not a marker\n");
      return landed;
    });
    const result = await s.errand(client, "open", { fromInbox: fromInbox(ONE) });
    claim.mockRestore();
    await rm(marker);
    expect(result).toMatchObject({ outcome: "refused", entryRecovery: { disposition: "retained" } });
    return result;
  }
  it.each<[what: string, change: (client: Client) => Promise<unknown>, said: string, state: string]>([
    ["came along", () => Promise.resolve(), `The Errand has the grant that entry ${ONE} was approved with`, "in-force"],
    ["was not used", edit, "Once the Errand is open, arc autonomy set merge-ready asks for a run again.", "none"],
    ["was not used under a setting", ({ root }) => configure(root, { "autonomy.ceiling": "task" }), "since a yes to one would be refused", "none"],
  ])("says that the approval %s, and the next open leaves it so", async (_what, change, said, state) => {
    const s = await approvedStarts(), { h: { a } } = s;
    await s.approve(a, ONE);
    await change(a);
    expect((await stoppedAfterClaim(s, a)).recommendedPromptText).toContain(said);
    expect(await standingOf(a, ONE)).toEqual({ status: "none" });
    expect(await s.errand(a, "open", {})).toMatchObject({ outcome: "applied" });
    expect(await s.standing(a)).toMatchObject({ state });
  });
});

describe("a start under partial protection, which makes no claim", { timeout: TWO_CLONES_MS }, () => {
  const partial = ({ root }: Client) => configure(root, { "branch.protection": "partial" });
  it("takes both versions of an approval in conflict away with the queue's member", async () => {
    const s = await approvedStarts(), { h: { b } } = s;
    await clash(s, ONE, "nothing");
    await partial(b);
    expect(await writtenTogether(b, () => s.start(b, ONE))).toContain("personal/errand-queue");
    expect(await standingOf(b, ONE)).toEqual({ status: "none" });
    expect(await openConflicts(b.store)).toBe(0);
  });
  it.each(["grant", "nothing"] as const)("takes an approval away where its entry had left the queue some other way, in conflict beside %s too", async keeps => {
    const s = await approvedStarts(), { h: { b } } = s;
    await clash(s, ONE, keeps);
    await seedQueue(s.contextOf(b), [{ inbox: "personal", id: TWO }]);
    await partial(b);
    expect(await s.start(b, ONE)).toMatchObject({ approval: { because: "setting", question: null } });
    expect(await standingOf(b, ONE)).toEqual({ status: "none" });
    expect(await openConflicts(b.store)).toBe(0);
    expect(await s.queued(b)).toEqual([TWO]);
  });
  it("writes nothing for an entry with no approval that is in no queue", async () => {
    const s = await approvedStarts(), { h: { a } } = s;
    await seedQueue(s.contextOf(a), [{ inbox: "personal", id: TWO }]);
    await partial(a);
    const batch = vi.spyOn(a.store, "batch");
    expect(await s.start(a, ONE)).not.toHaveProperty("approval");
    expect(batch).not.toHaveBeenCalled();
  });
});

it("has an overlap found right after the open as the run's first stop, which holds everything until it is answered", { timeout: TWO_CLONES_MS }, async () => {
  const s = await approvedStarts(), { h: { a } } = s;
  await s.approve(a, ONE);
  await s.start(a, ONE);
  const generation = (await s.standing(a)).release?.generation ?? null, owner = await s.ownerOf(a);
  const review = () => checkAutonomyAct({ store: a.store, owner, checkoutRoot: a.root, exec: a.exec, identity: "andrew" }, { act: { kind: "review", head: "HEAD" }, namedBy: "arc autonomy boundary", generation, approval: null });
  expect(await review()).toMatchObject({ outcome: "admitted", released: { by: "grant", generation } });
  const overlap = [{ workItem: "sort-exports", paths: ["src/order.ts"] }];
  const noted = await noteOnRun({ store: a.store, checkoutRoot: a.root, exec: a.exec, identity: andrew, ...s.drawing },
    AutonomyBreakOutRequestSchema.parse({ schemaVersion: 1, found: "Another open Errand changes the same file.", recommendation: "Wait until it has merged.", overlap }));
  if (noted.outcome !== "noted") throw new Error(JSON.stringify(noted));
  expect(noted.report).toContain("**Overlap:** the work item `sort-exports` touches `src/order.ts` too.");
  expect(await s.logged(a)).toMatchObject([{ type: "change", kind: "given" }, { id: noted.entry, type: "stop", kind: "break-out", overlap }]);
  expect(await s.standing(a)).toMatchObject({ state: "in-force", owed: { unansweredStops: [{ id: noted.entry }] } });
  expect(await review()).toMatchObject({ outcome: "refused", reason: "stop-unanswered", condition: expect.stringContaining(noted.entry) });
});
