/** a damaged queue is replaced by following its refusal as printed, and any conflicts it lists are named in that repair */
import { describe, expect, it } from "vitest";
import { resolveQueueExecutionOffer } from "../../src/lib/inbox/offer.js";
import { listErrandQueue, setErrandQueue, type ErrandQueueResult } from "../../src/lib/inbox/queue.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { asSeen, personal, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { makeGitExec } from "../helpers/integration.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
type Refused = Extract<ErrandQueueResult, { state: "refused" }>;
const one = "11111111", two = "22222222", three = "33333333";
const NOTE = "Queue instructions.\n<!-- Keep this note. -->\n\n";

async function threeQueued() {
  const h = await createInboxRaceHarness();
  await h.inbox("personal", [entry(one, "One"), entry(two, "Two"), entry(three, "Three")].join("\n\n"));
  expect(await setQueue(h.context, personal(one, two, three))).toMatchObject({ state: "set" });
  return h;
}

async function savedQueue(h: Harness): Promise<StoreRecord> {
  return success(await h.fixture.store.read({ reference: h.fixture.reference("personal/errand-queue") }));
}

/** put a text in the queue that no command would write */
async function plantQueue(h: Harness, change: (content: string) => string): Promise<void> {
  const queue = await savedQueue(h), { ref, path } = expandStoredPath(queue.reference);
  const parent = (await makeGitExec(h.fixture.root)("git", ["rev-parse", ref])).stdout.trim(), entries = await capturedEntries(h.fixture, ref);
  await plantRef(h.fixture.root, ref, entries.map(item => item.path === path ? { path, content: change(queue.content) } : item), { parents: [parent] });
}

async function listedRefusal(context: InboxContext): Promise<Refused> {
  const listed = await listErrandQueue(context);
  if (listed.state !== "refused") throw new Error("Expected the listing to refuse");
  return listed;
}

/** the set that a damaged queue's refusal asks for */
async function repairOf({ foundVersion, conflicts }: Refused, context: InboxContext, ...ids: string[]) {
  return { schemaVersion: 1, expectedVersion: foundVersion, members: await asSeen(context, personal(...ids)),
    ...(conflicts === undefined ? {} : { settles: conflicts.map(({ id }) => id) }) };
}

describe("a damaged queue", () => {
  it.each([["a rank that is none", (content: string) => content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`")],
    ["two members of one ID", (content: string) => content.replace(two, one)],
    ["a member of no inbox", (content: string) => content.replace("- _Inbox:_ `personal`\n", "")],
    ["a member without an ID", (content: string) => content.replace(`- _Id:_ \`${two}\``, "")],
    ["a comment that is never closed before its members", (content: string) => content.replace("## Queue\n", "## Queue\n\n<!-- unfinished\n")],
    ["a comment that is never closed before its heading", (content: string) => `<!-- unfinished\n${content}`],
    ["a comment that is never closed after a rank that is none", (content: string) => `${content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`")}\n<!-- unfinished\n`],
    ["a comment that is never closed after its members", (content: string) => `${content}\n<!-- unfinished\n`],
    ["a comment that is never closed in a section after it", (content: string) => `${content}\n## Notes\n\n<!-- unfinished\n`]] as const)("with %s is repaired by following its refusal as printed", async (_damage, change) => {
    const h = await threeQueued();
    await plantQueue(h, content => NOTE + change(content));
    const refused = await listedRefusal(h.context);
    expect(refused).toMatchObject({ code: "record-malformed", foundVersion: (await savedQueue(h)).version,
      remedy: { text: expect.stringMatching(/`arc errand queue set`, passing that refusal's `foundVersion` as `expectedVersion`.*its entry's `version`.*`conflicts`.*`settles`/u) } });
    expect(refused).not.toHaveProperty("conflicts");
    const repair = await repairOf(refused, h.context, three, one);
    expect(await setErrandQueue({ ...repair, members: personal(three, one) }, h.context), "no member counts as already there")
      .toMatchObject({ state: "refused", code: "entries-refused", left: [{ id: three, code: "invalid-input" }, { id: one, code: "invalid-input" }] });
    expect(await setErrandQueue(repair, h.context)).toMatchObject({ state: "set", members: [{ id: three }, { id: one }] });
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: three, title: "Three" }, { id: one, title: "One" }], conflicts: [] });
    expect((await savedQueue(h)).content).toContain(NOTE.trim());
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: `personal:${three}` } } });
  });

  it("is repaired only with entries that are still as they were seen", async () => {
    const h = await threeQueued();
    await plantQueue(h, content => content.replace(three, one));
    const refused = await listedRefusal(h.context), repair = await repairOf(refused, h.context, one, two), damaged = await savedQueue(h);
    await saveList(h.other, h.fixture.reference("personal/inbox"), content => content.replace("**Two**", "**Two, edited**"));
    expect(await setErrandQueue(repair, h.context)).toMatchObject({ state: "refused", code: "entries-refused", left: [{ id: two, code: "changed-entry" }] });
    expect(await savedQueue(h)).toEqual(damaged);
    expect(await setErrandQueue(await repairOf(refused, h.context, one, two), h.context)).toMatchObject({ state: "set", members: [{ id: one }, { id: two, title: "Two, edited" }] });
  });
});

it("a queue that a sync left damaged and in conflict is repaired by naming the conflicts that its refusal lists", async () => {
  const h = await threeQueued(), store = h.fixture.remote(true);
  if (store === undefined) throw new Error("Expected a second clone");
  success(await h.fixture.store.push());
  const peer: InboxContext = { ...h.context, store };
  await saveList(store, (await savedQueue(h)).reference, content => content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"));
  expect(await setQueue(h.context, personal(two, three, one))).toMatchObject({ state: "set" });
  success(await h.fixture.store.pull());

  const refused = await listedRefusal(h.context);
  expect(refused).toMatchObject({ code: "record-malformed", foundVersion: (await savedQueue(h)).version,
    conflicts: [{ entry: one, current: { text: expect.stringContaining("bad rank") }, incoming: { inbox: "personal", title: "One" } }] });
  const { settles, ...unnamed } = await repairOf(refused, h.context, two, one);
  expect(await setErrandQueue(unnamed, h.context)).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts: refused.conflicts });
  expect(await setErrandQueue({ ...unnamed, settles }, h.context)).toMatchObject({ state: "set", members: [{ id: two }, { id: one }] });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", conflicts: [] });
  success(await h.fixture.store.push());
  expect(await listErrandQueue(peer), "the other clone has the repair").toMatchObject({ state: "listed", members: [{ id: two }, { id: one }], conflicts: [] });
}, timeLimit("derived147790ms"));
