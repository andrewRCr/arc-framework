/** a set of moves is judged again by the records as they stand when it is written, and lands whole or not at all */
import { expect, it } from "vitest";
import { appendEntry } from "../../src/lib/inbox/entry-text.js";
import { routeEntries } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../src/lib/store/limits.js";
import { inCheckout } from "../helpers/entry-in-place.js";
import { makeGitExec } from "../helpers/integration.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, moveOf, saveList, settledEntries } from "../helpers/inbox-route.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444";
const ids = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ id }) => id);

async function lists() {
  const h = await createInboxRaceHarness();
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal: personal.reference, project: project.reference, unit: (await h.workUnit("target")).reference.owner.name };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}

const threeMoves = async ({ h, unit }: Awaited<ReturnType<typeof lists>>) => [await moveOf(h.context, "personal", one, "project"),
  await moveOf(h.context, "personal", two, unit), await moveOf(h.context, "project", three, "personal", { section: "Errand" })];

it("moves the others when another session changes one entry after the check, and names that one", async () => {
  await expectObservationsToRefuse(async observations => {
    const set = await lists(), { h, personal, unit } = set, moves = await threeMoves(set);
    const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, personal, text => text.replace("**One**", "**Changed**")) });
    const result = await routeEntries(moves, context);
    return { writes, assertRefused: async () => {
      const left = await listedEntry(h.context, "personal", one);
      expect(left.title).toBe("Changed");
      expect(settledEntries(result)).toMatchObject([{ id: one, outcome: "left", code: "changed-entry", foundVersion: left.version }, { id: two, outcome: "routed" }, { id: three, outcome: "routed" }]);
      expect([await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, unit)]).toEqual([[one, three], [], [two]]);
      expect(await routeEntries([{ ...moves[0]!, expectedVersion: left.version }], h.context)).toMatchObject({ entries: [{ outcome: "routed" }] });
    } };
  });
});

it("goes again whole and lands over an unrelated capture, keeping it", async () => {
  const set = await lists(), { h, project, unit } = set, moves = await threeMoves(set);
  const { context, writes } = raced(h, { rival: () => saveList(h.other, project, text => appendEntry(text, "Inbox", entry(four, "Capture"))) });
  expect(settledEntries(await routeEntries(moves, context)).map(({ outcome }) => outcome)).toEqual(["routed", "routed", "routed"]);
  expect([await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, unit)]).toEqual([[three], [four, one], [two]]);
  expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/inbox", "project-inbox/inbox", "personal/errand-queue", "personal/routing-receipt"]) }]);
});

it("leaves the entry that a partial Errand holds in this clone, and moves the rest", async () => {
  const set = await lists(), { h } = set, root = h.fixture.root, moves = await threeMoves(set);
  await writeWorktreeMarker(root, partialErrandMarker("small-fix", { originEntry: `personal:${two}`, originEntryVersion: moves[1]!.expectedVersion }));
  expect(settledEntries(await routeEntries(moves, inCheckout(h.context, root)))).toMatchObject([{ outcome: "routed" }, { outcome: "left", code: "entry-in-flight", errand: "small-fix" }, { outcome: "routed" }]);
  expect(await ids(h.context, "personal")).toEqual([two, three]);
});

it("writes nothing when it names one entry twice, by one name of its list or by two, and lands once it names each once", async () => {
  const set = await lists(), { h, unit } = set, { owner } = (await h.workUnit("holder", "test-user", "active", entry(four, "Four"))).reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error("A stored work unit has a UID");
  const [first, ...others] = await threeMoves(set), move = await moveOf(h.context, owner.name, four, "project");
  expect(await routeEntries([first!], h.context), "a move that leaves receipts").toMatchObject({ entries: [{ outcome: "routed" }] });
  const refs = async () => (await makeGitExec(h.fixture.root)("git", ["for-each-ref", "--format=%(refname) %(objectname)", "--exclude=refs/arc/tmp/", "refs/arc/"])).stdout, before = await refs();
  expect(before).toContain("refs/arc/project/inbox");
  for (const again of [{ ...move, to: "personal", section: "Errand" }, { ...move, list: owner.uid }]) {
    expect(await routeEntries([...others, move, again], h.context)).toMatchObject({ state: "refused", code: "invalid-input",
      reason: expect.stringMatching(new RegExp(`names entry \\S+:${four} twice\\. Nothing was written`, "u")), remedy: { text: expect.stringContaining("Name each entry once") } });
    expect(await refs(), "every list and receipt is as it was").toBe(before);
  }
  expect(settledEntries(await routeEntries([...others, move], h.context)).map(({ outcome }) => outcome)).toEqual(["routed", "routed", "routed"]);
  expect([await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, unit)]).toEqual([[three], [one, four], [two]]);
});

it("writes nothing when it would take a list past the size cap, and lands once entries are taken out of that list first", async () => {
  const set = await lists(), { h, project, unit } = set;
  await saveList(h.other, project, text => {
    const half = `${text.replace("Prose", "x".repeat(PROJECTED_RECORD_MAX_BYTES / 2))}\n${entry(four, "Four", "FILL")}\n`;
    return half.replace("FILL", "x".repeat(PROJECTED_RECORD_MAX_BYTES - half.length));
  });
  const [into, elsewhere, out] = await threeMoves(set), all = async () => [await listed(h.context, "personal"), await listed(h.context, "project"), await listed(h.context, unit)], before = await all();
  expect(await routeEntries([elsewhere!, into!], h.context)).toMatchObject({ state: "refused", code: "record-malformed",
    reason: expect.stringMatching(new RegExp(`the project inbox past ${PROJECTED_RECORD_MAX_BYTES} bytes.*Nothing was written`, "u")), remedy: { text: expect.stringContaining("Name fewer moves to that list, or take entries out of it first") } });
  expect(await all()).toEqual(before);
  expect(settledEntries(await routeEntries([out!, elsewhere!, into!], h.context)).map(({ outcome }) => outcome), "one that leaves makes room").toEqual(["routed", "routed", "routed"]);
  expect(await ids(h.context, "project")).toEqual([four, one]);
});
