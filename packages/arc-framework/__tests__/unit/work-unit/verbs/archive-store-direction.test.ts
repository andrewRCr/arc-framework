/** a landing takes the work it completes out of the project's order, and stands whatever becomes of that */
import { describe, expect, it } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { runArchive } from "../../../../src/lib/work-unit/verbs/archive.js";
import { directionReference, entryText, outcomeText } from "../../../helpers/direction-document.js";
import { breakAfterAct, DOCUMENT_STATES, expectSaid, readsAtBothSizes, savedDirection, saveDirection } from "../../../helpers/direction-states.js";
import { storeOnlyTransition } from "../../../helpers/store/fence-repository.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { createMemoryRemote } from "../../../helpers/store/sync.js";

const REPAIR = "arc direction tidy", ID = "a0000001";
const GOAL = outcomeText("aaaaaaaa", "Ready by spring"), FIRST = entryText(ID, "First", ["one"]), SECOND = entryText("a0000002", "Second", ["two"]), BOTH = entryText("a0000003", "Both", ["one", "two"]);
const CONFIRMED = "# Direction\n\n- _Order confirmed:_ `2026-01-15`\n\n";

/** a project in which `one` and `two` are being built, with the document given */
async function project(content?: string) {
  const h = createLifecycleHarness();
  for (const name of ["one", "two"]) await h.seedMeta(name);
  if (content !== undefined) await saveDirection(h.store, () => content);
  return { ...h, now: () => savedDirection(h.store),
    land: (name: string, store: Store = h.store) => runArchive({ executor: storeOnlyTransition(store, "/repo"), identity: "test-user", fs: { readdir: async () => [] },
      clock: () => new Date("2026-10-14T12:00:00Z") }, { name, prUrl: "https://github.com/o/r/pull/1" }),
    placed: async (name: string) => lifecycleSuccess(await h.store.read({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })) })).placement?.kind };
}
type Landed = Awaited<ReturnType<Awaited<ReturnType<typeof project>>["land"]>>;
function warningsOf(result: Landed): string[] {
  if (result.status !== "archived") throw new Error(result.reason);
  return result.warnings;
}

describe("a landing", () => {
  it("takes out each entry whose every name has now shipped, recorded as done with the names, and says nothing of it", async () => {
    const p = await project(CONFIRMED + GOAL + FIRST + SECOND + BOTH);
    expect(warningsOf(await p.land("one"))).toEqual([]);
    expect(await p.now()).toBe(CONFIRMED + GOAL + SECOND + BOTH);
    expect(warningsOf(await p.land("two"))).toEqual([]);
    expect(await p.now()).toBe(CONFIRMED + GOAL);
    const [last, first] = lifecycleSuccess(await p.store.history({ reference: directionReference })).map(({ provenance }) => provenance);
    expect(first).toMatchObject({ verb: "archive", lifecycleAction: "remove", removals: [{ id: ID, title: "First", kind: "done", reason: "Shipped: one", removedBy: "test-user" }] });
    expect(last).toMatchObject({ removals: [{ id: "a0000002", reason: "Shipped: two" }, { id: "a0000003", reason: "Shipped: one, two" }] });
  });

  it("changes the document in a write of its own, after its own", async () => {
    const p = await project(FIRST), batches: string[][] = [];
    const store: Store = Object.assign(Object.create(p.store) as Store, { batch: (input: Parameters<Store["batch"]>[0]) => { batches.push(input.writes.map(({ reference: { kind } }) => kind)); return p.store.batch(input); } });
    warningsOf(await p.land("one", store));
    expect(batches).toEqual([["work-item/meta"], ["project-vector/direction"]]);
  });

  it("leaves an entry that names it beside a name in doubt, which the entry's own flag says", async () => {
    const text = entryText(ID, "First", ["one", "gone"]), p = await project(text);
    expect(warningsOf(await p.land("one"))).toEqual([]);
    expect(await p.now()).toBe(text);
  });

  it("finds nothing to do when it is run again", async () => {
    const p = await project(FIRST + SECOND);
    warningsOf(await p.land("one"));
    const version = lifecycleSuccess(await p.store.version());
    expect(warningsOf(await p.land("one"))).toEqual([]);
    expect(lifecycleSuccess(await p.store.version())).toBe(version);
  });

  it("finishes, when it is run again, what an interrupted run missed", async () => {
    const p = await project(FIRST + SECOND);
    expect(warningsOf(await p.land("one", breakAfterAct(p.store, "batch")))).toEqual([expect.stringContaining("bad object")]);
    expect(await p.now()).toBe(FIRST + SECOND);
    expect(warningsOf(await p.land("one"))).toEqual([]);
    expect(await p.now()).toBe(SECOND);
  });
});

describe("a landing that cannot change the document", () => {
  it.each(DOCUMENT_STATES)("stands with the document $state", async state => {
    const p = await project(), store = await state.arrange(p.store, FIRST + SECOND, ID);
    expectSaid(state, warningsOf(await p.land("one", store)), REPAIR);
    expect(await p.placed("one")).toBe("completed");
    if (state.state === "readable") expect(await p.now()).toBe(SECOND);
    else if (state.state !== "absent") expect(await p.now()).toContain("First");
  });

  it("stands and says so when the archive was not told who acts, which a removal records", async () => {
    const p = await project(FIRST), landed = await runArchive({ executor: storeOnlyTransition(p.store, "/repo"), fs: { readdir: async () => [] }, clock: () => new Date("2026-10-14T12:00:00Z") }, { name: "one", prUrl: "https://github.com/o/r/pull/1" });
    expect(warningsOf(landed)).toEqual([expect.stringMatching(/^The project's direction document was not updated\. ARC does not know who acted[^\n]*`arc direction tidy`[^\n]*$/u)]);
    expect(await p.now()).toBe(FIRST);
  });

  it.each(["list", "batch"] as const)("stands when the store throws in the document's %s", async operation => {
    const p = await project(FIRST), store = breakAfterAct(p.store, operation, (landed, input) => landed > 0 && (operation === "batch" || JSON.stringify(input).includes("project-vector")));
    expect(warningsOf(await p.land("one", store))).toEqual([expect.stringMatching(/^The project's direction document was not updated\. [^\n]*bad object[^\n]*`arc direction tidy`[^\n]*$/u)]);
    expect(await p.placed("one")).toBe("completed");
  });
});

/** a push's answer as it reads when everything went but the document, whose publication is then reported by itself */
function leaveOut(pushed: Awaited<ReturnType<Store["push"]>>): Awaited<ReturnType<Store["push"]>> {
  const { publishes, ...result } = lifecycleSuccess(pushed);
  return { status: "ok", result: { ...result, publishes: [...publishes.filter(({ families }) => !families.includes("project-vector")),
    { families: ["project-vector"], status: "failed", retryCount: 0, waitedMs: 0, failure: { code: "refused", class: "terminal", message: "rejected", condition: "The document's ref is damaged.", remedy: { text: "Repair the ref, then retry." } } }] } };
}

describe("what a landing publishes", () => {
  /** a project with a remote, and how often a landing in it publishes */
  async function published(content: string) {
    const p = await project(content), remote = createMemoryRemote();
    p.store.context.publication.remote = remote;
    let pushes = 0;
    const counted = (answer: (push: () => ReturnType<Store["push"]>, count: number) => ReturnType<Store["push"]> = push => push()): Store =>
      Object.assign(Object.create(p.store) as Store, { push: () => { pushes += 1; return answer(() => p.store.push(), pushes); } });
    return { ...p, remote, counted, pushes: () => pushes, sent: () => [...remote.state.records.values()].find(({ reference }) => reference.kind === directionReference.kind)?.content };
  }

  it("is sent once more only when an entry left", async () => {
    const p = await published(FIRST + entryText("a0000003", "Both", ["two", "three"]));
    warningsOf(await p.land("two", p.counted()));
    expect(p.pushes()).toBe(1);
    warningsOf(await p.land("one", p.counted()));
    expect(p.pushes()).toBe(3);
    expect(p.sent()).toBe(entryText("a0000003", "Both", ["two", "three"]));
  });

  it.each([["is refused", async (p: Awaited<ReturnType<typeof published>>, push: () => ReturnType<Store["push"]>) => { p.remote.condition = "refusing"; return push(); }, "Remote policy refuses this publish."],
    ["leaves the document alone out", async (_: unknown, push: () => ReturnType<Store["push"]>) => leaveOut(await push()), "The document's ref is damaged."],
    ["fails", () => Promise.reject(new Error("git ended with 128")), "git ended with 128"]] as const)("is warned of when that second time %s, with the archive as its remedy, and the archive sends it later", async (_, second, reason) => {
    const p = await published(FIRST), owner = lifecycleSuccess(await p.store.read({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "one" })) })).reference.owner;
    const result = await p.land("one", p.counted((push, count) => count === 1 ? push() : second(p, push)));
    expect(warningsOf(result)).toEqual([expect.stringMatching(/^[^\n]+$/u)]);
    expect(warningsOf(result)[0]).toContain(reason);
    expect(warningsOf(result)[0]).toContain(`\`arc archive ${"uid" in owner ? owner.uid ?? "" : ""}\``);
    expect(result).toMatchObject({ status: "archived" });
    expect(await p.now()).not.toContain("First");
    if (_ !== "leaves the document alone out") expect(p.sent()).toBe(FIRST);
    p.remote.condition = "available";
    expect(warningsOf(await p.land("one"))).toEqual([]);
    expect(p.sent()).toBe(await p.now());
  });
});

it("adds one read of the document and no listing, with 1,000 shipped units as with 10", async () => {
  const { few, many } = await readsAtBothSizes(async () => {
    const p = await project(CONFIRMED + GOAL + FIRST + SECOND);
    return { store: p.store, act: async store => { warningsOf(await p.land("one", store)); expect(await p.now()).toBe(CONFIRMED + GOAL + SECOND); } };
  });
  expect(many).toEqual(few);
  expect(few.following).toEqual(["list project-vector/direction"]);
});
