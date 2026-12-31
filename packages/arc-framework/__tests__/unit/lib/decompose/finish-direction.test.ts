/** a finished split puts the units that its work went to into the project's order and that of the person who acts, shows that before
 * it is approved, and stands whatever becomes of it */
import { describe, expect, it } from "vitest";
import { acquireDecomposeTerminal } from "../../../../src/lib/decompose/acquire-terminal.js";
import type { CutMap } from "../../../../src/lib/decompose/cut-map-schema.js";
import { runStoreDecomposeFinish } from "../../../../src/lib/decompose/finish.js";
import type { DecomposeFinishReport } from "../../../../src/lib/decompose/finish-report.js";
import { readSplitWork } from "../../../../src/lib/decompose/split-work.js";
import { followSplit, previewSplit } from "../../../../src/lib/direction/after-split.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { RecordReferenceSchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { readWorkUnit } from "../../../../src/lib/store/lifecycle-write.js";
import { createDefaultLocusPorts } from "../../../../src/lib/work-unit/locus-ports.js";
import { createDecomposeExtractionFixture } from "../../../fixtures/decompose-extraction.js";
import { createDecomposeTerminalFixture } from "../../../fixtures/decompose-terminal.js";
import { directionReference, entryText, outcomeText, ownReference } from "../../../helpers/direction-document.js";
import { breakAfterAct, DOCUMENT_STATES, MINE, expectSaid, readsAtBothSizes, savedDirection, saveDirection } from "../../../helpers/direction-states.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";

const ID = "a0000001", REPAIR = "arc direction check origin", COHORT = "It is a cohort's document, which is no design unit.", IDLE = "The map sends no work to it.";
const SHARED = "project-direction", OWN = "personal-direction";
const NAMED = entryText(ID, "Named", ["first", "origin", "last"]), OTHER = entryText("a0000002", "Other", ["origin-two"]), MINE_NAMED = entryText("b0000001", "Mine", ["origin"]);
const line = (...names: string[]) => names.map(name => `\`${name}\``).join(", ");
type Fixture = Awaited<ReturnType<typeof createDecomposeTerminalFixture>> | Awaited<ReturnType<typeof createDecomposeExtractionFixture>>;

/** a split of `origin` into `member-a` and `member-b`, up to its preview, and what `home` gets of it */
async function retiring(home?: "work-unit" | "draft-block" | "nothing", options: { atCap?: boolean } = {}) {
  const h = await createDecomposeTerminalFixture({ ...options, withHome: home !== undefined, authorMap: map => { if (home !== undefined) sendHome(map, home); } });
  h.ctx.executor.locusPorts = { ...createDefaultLocusPorts(), findHoldingCheckout: async () => ({ kind: "none" as const }) };
  if (home === undefined) return h;
  const { reference } = lifecycleSuccess(await readWorkUnit(h.store, "home")), draft = lifecycleSuccess(await h.store.read({ reference: recordReferences["work-item/draft"](reference.owner) }));
  await h.handEdit(draft, `${draft.content}\n## Scope\n\nWork that came from the origin.\n`);
  return h;
}
function sendHome(map: CutMap, home: "work-unit" | "draft-block" | "nothing"): void {
  const [allocation] = map.authoring.sourceAllocations, destination = map.authoring.destinations.at(-1);
  if (allocation?.disposition.kind !== "target" || destination?.kind !== "existing-home") throw new Error("Expected work that goes to the existing unit");
  if (home === "draft-block") destination.target = { kind: "draft-block", slug: "home", locator: allocation.disposition.targetLocator };
  if (home === "nothing") { allocation.disposition.destinationId = "member-a"; allocation.disposition.targetLocator.artifact = "draft-member-a.md"; }
}

async function report(h: Fixture, applyAuthority?: string): Promise<DecomposeFinishReport> {
  const finished = await runStoreDecomposeFinish(h.ctx, "origin", applyAuthority === undefined ? {} : { applyAuthority });
  if (finished.status === "refused") throw new Error(JSON.stringify(finished));
  return finished.result;
}
async function preview(h: Fixture) {
  const shown = await report(h);
  if (shown.kind !== "preview") throw new Error(JSON.stringify(shown));
  return shown;
}
/** finish the split in a store of its own, as approved, and give what it says */
async function finish(h: Fixture, store: Store = h.store, { applyAuthority }: { applyAuthority: string } = { applyAuthority: "" }): Promise<readonly string[]> {
  const authority = applyAuthority === "" ? (await preview(h)).applyAuthority : applyAuthority;
  h.ctx.executor.store = store;
  const applied = await report(h, authority);
  h.ctx.executor.store = h.store;
  if (applied.kind !== "applied") throw new Error(JSON.stringify(applied));
  return applied.notices;
}

describe("the names that a finished split puts into an entry", () => {
  it("are the new units in the origin's place when it retires the origin, and the rest of the line stays", async () => {
    const h = await retiring(), content = outcomeText("aaaaaaaa", "`origin` is ready") + NAMED + OTHER;
    await saveDirection(h.store, () => content);
    expect(await finish(h)).toEqual([]);
    expect(await savedDirection(h.store)).toBe(content.replace(line("first", "origin", "last"), line("first", "member-a", "member-b", "last")));
    const [last] = lifecycleSuccess(await h.store.history({ reference: directionReference }));
    expect(last?.provenance).toMatchObject({ verb: "decompose", lifecycleAction: "edit" });
  });

  it("are the units that hold the work after the origin when it keeps the origin", async () => {
    const h = await createDecomposeExtractionFixture();
    await saveDirection(h.store, () => NAMED + OTHER);
    expect(await finish(h)).toEqual([]);
    expect(await savedDirection(h.store)).toBe(NAMED.replace(line("origin"), line("origin", "member-a", "home")) + OTHER);
  });

  it.each([["work-unit", ["member-a", "member-b", "home"], []], ["draft-block", ["member-a", "member-b", "home"], []], ["nothing", ["member-a", "member-b"], [{ name: "home", reason: IDLE }]]] as const)(
    "hold an existing unit that the map names when it got work: %s", async (home, names, notAdded) => {
      const h = await retiring(home);
      await saveDirection(h.store, () => NAMED);
      expect((await preview(h)).direction).toEqual({ entries: [{ document: SHARED, id: ID, title: "Named", before: ["first", "origin", "last"], after: ["first", ...names, "last"] }], notAdded, problems: [] });
      expect(await finish(h)).toEqual([]);
      expect(await savedDirection(h.store)).toBe(NAMED.replace(line("origin"), line(...names)));
    });

  it("hold an existing unit by the name it has now, though the map has one that it gave up", async () => {
    const h = await retiring("work-unit"), read = await acquireDecomposeTerminal(h.ctx, "origin");
    if (read.status === "refused") throw new Error(JSON.stringify(read));
    const homes = read.result.homes.map(home => ({ ...home, primary: { ...home.primary, reference: RecordReferenceSchema.parse({ ...home.primary.reference, owner: { ...home.primary.reference.owner, name: "new-home" } }) } }));
    expect(readSplitWork({ ...read.result, homes }, true).units).toEqual(["member-a", "member-b", "new-home"]);
  });

  it("repeat none that is on the line already", async () => {
    for (const [h, before, after] of [[await retiring(), ["member-b", "origin", "last"], ["member-b", "member-a", "last"]],
      [await createDecomposeExtractionFixture(), ["home", "origin", "last"], ["home", "origin", "member-a", "last"]]] as const) {
      await saveDirection(h.store, () => entryText(ID, "Named", [...before]));
      expect(await finish(h)).toEqual([]);
      expect(await savedDirection(h.store)).toBe(entryText(ID, "Named", [...after]));
    }
  });

  it("leave a cohort's document out, which the preview says", async () => {
    const h = await retiring(undefined, { atCap: true }), read = await acquireDecomposeTerminal(h.ctx, "origin");
    if (read.status === "refused") throw new Error(JSON.stringify(read));
    read.result.map.authoring.destinations.push({ kind: "cohort-coordination", destinationId: "z-group", cohort: "group/child" });
    const split = readSplitWork(read.result, true);
    expect(split).toMatchObject({ units: ["member-a", "member-b"], notAdded: [{ name: "group/child", reason: COHORT }] });
    await saveDirection(h.store, () => NAMED);
    expect(await previewSplit(split, h.ctx.executor)).toMatchObject({ notAdded: [{ name: "group/child", reason: COHORT }] });
    expect(await followSplit(split, h.ctx.executor)).toEqual({ notices: [], changed: [SHARED] });
    expect(await savedDirection(h.store)).not.toContain("group");
  });

  it("change nothing while another open unit has the origin's name, which an entry may mean", async () => {
    const h = await retiring(), read = await acquireDecomposeTerminal(h.ctx, "origin");
    if (read.status === "refused") throw new Error(JSON.stringify(read));
    const { acquired } = read.result, own = acquired.lifecycleEntries.find(({ reference }) => reference.owner.name === "origin");
    if (own === undefined) throw new Error("Expected the origin to be listed");
    const namesake = { ...own, reference: { ...own.reference, owner: { ...own.reference.owner, uid: "12345678-abcd-4abc-8abc-123456789abc" } } } as typeof own;
    const withNamesake = (entry: typeof own) => readSplitWork({ ...read.result, acquired: { ...acquired, lifecycleEntries: [...acquired.lifecycleEntries, entry] } }, true);
    // one that has shipped gave the name up to the open unit, so no entry means it
    expect(withNamesake({ ...namesake, placement: { kind: "completed", quarter: "2026-q1" } } as typeof own).isAmbiguous).toBe(false);
    const split = withNamesake(namesake);
    await saveDirection(h.store, () => OTHER);
    expect(await followSplit(split, h.ctx.executor)).toEqual({ notices: [], changed: [] });
    await saveDirection(h.store, () => NAMED);
    expect(await followSplit(split, h.ctx.executor)).toEqual({ changed: [], notices: [expect.stringMatching(/^The project's direction document was not updated\. Another open design unit is named `origin` too[^\n]*`arc direction check origin`[^\n]*`member-a`, `member-b` in place of `origin`[^\n]*$/u)] });
    expect(await savedDirection(h.store)).toBe(NAMED);
    expect(await previewSplit(split, h.ctx.executor)).toMatchObject({ entries: [{ before: ["first", "origin", "last"], after: ["first", "origin", "last"] }], problems: [{ reason: expect.stringContaining("Another open design unit") }] });
  });
});

describe.each([["that retires its origin", () => retiring()], ["that keeps its origin", () => createDecomposeExtractionFixture()]] as const)("a split %s", (_, prepare) => {
  const isRetired = _ === "that retires its origin", after = isRetired ? ["member-a", "member-b"] : ["origin", "member-a", "home"];

  it("shows each entry that it changes before it is approved, and nothing when no entry names the origin", async () => {
    const h = await prepare(), before = lifecycleSuccess(await h.store.version());
    expect(await preview(h)).not.toHaveProperty("direction");
    expect(lifecycleSuccess(await h.store.version())).toBe(before);
    await saveDirection(h.store, () => OTHER);
    expect(await preview(h)).not.toHaveProperty("direction");
    await saveDirection(h.store, () => NAMED + OTHER + entryText("a0000003", "Third", ["origin"]));
    expect((await preview(h)).direction).toEqual({ notAdded: [], problems: [], entries: [
      { document: SHARED, id: ID, title: "Named", before: ["first", "origin", "last"], after: ["first", ...after, "last"] }, { document: SHARED, id: "a0000003", title: "Third", before: ["origin"], after }] });
  });

  it("is approved for the split alone, whatever the document says and however it changes before the split is made", async () => {
    const h = await prepare(), { applyAuthority } = await preview(h);
    await saveDirection(h.store, () => NAMED);
    expect((await preview(h)).applyAuthority).toBe(applyAuthority);
    const moved = entryText("a0000003", "Third", ["origin"]);
    await saveDirection(h.store, () => OTHER + moved);
    expect(await finish(h, h.store, { applyAuthority })).toEqual([]);
    expect(await savedDirection(h.store)).toBe(OTHER + moved.replace(line("origin"), line(...after)));
  });

  it("changes the document in a write of its own, after its own", async () => {
    const h = await prepare(), batches: string[][] = [];
    await saveDirection(h.store, () => NAMED);
    await finish(h, Object.assign(Object.create(h.store) as Store, { batch: (input: Parameters<Store["batch"]>[0]) => { batches.push(input.writes.map(({ reference: { kind } }) => kind)); return h.store.batch(input); } }));
    expect(batches).toHaveLength(2);
    expect(batches[0]).not.toContain("project-vector/direction");
    expect(batches[1]).toEqual(["project-vector/direction"]);
  });

  it.each(DOCUMENT_STATES)("stands with the document $state", async state => {
    const h = await prepare(), approved = await preview(h), store = await state.arrange(h.store, NAMED + OTHER, ID), notices = await finish(h, store, approved);
    expectSaid(state, notices, REPAIR);
    if (state.state === "readable") expect(await savedDirection(h.store)).toBe(NAMED.replace(line("origin"), line(...after)) + OTHER);
    if (state.says !== null) expect(notices[0]).toContain(`${isRetired ? "`member-a`, `member-b` in place of" : "`member-a`, `home` after"} \`origin\``);
    expect((await h.store.read({ reference: directionReference })).status).toBe(state.state === "absent" ? "refused" : "ok");
    expect((await report(h)).kind).toBe("landed");
  });

  it.each(DOCUMENT_STATES.filter(({ state }) => state === "in conflict" || state === "unreadable"))("previews the split with the document $state, saying what keeps it from being updated", async state => {
    const h = await prepare();
    await state.arrange(h.store, NAMED, ID);
    const { direction } = await preview(h);
    expect(direction).toEqual({ entries: [], notAdded: [], problems: [{ document: SHARED, reason: expect.any(String), remedy: expect.objectContaining({ text: expect.stringContaining("`arc decompose origin --finish`") }) }] });
    expect(`${direction?.problems[0]?.reason ?? ""} ${direction?.problems[0]?.remedy.text ?? ""}`).toMatch(state.says ?? "");
  });

  it.each(["list", "batch"] as const)("stands when the store throws in the document's %s", async operation => {
    const h = await prepare();
    await saveDirection(h.store, () => NAMED);
    const notices = await finish(h, breakAfterAct(h.store, operation, (landed, input) => landed > 0 && (operation === "batch" || JSON.stringify(input).includes("project-vector"))));
    expect(notices).toEqual([expect.stringMatching(/^The project's direction document was not updated\. [^\n]*bad object[^\n]*`arc direction check origin`[^\n]*$/u)]);
    expect((await report(h)).kind).toBe("landed");
  });

  it("previews when the store throws in the document's list", async () => {
    const h = await prepare();
    h.ctx.executor.store = breakAfterAct(h.store, "list", (_landed, input) => JSON.stringify(input).includes("project-vector"));
    expect((await preview(h)).direction).toMatchObject({ entries: [], problems: [{ reason: expect.stringContaining("bad object") }] });
  });

  it("shows the entries of each document under its name, and is approved for the split alone however a person's own order changes", async () => {
    const h = await prepare(), bare = (await preview(h)).applyAuthority;
    await saveDirection(h.store, () => NAMED);
    await saveDirection(h.store, () => MINE_NAMED, MINE);
    const shown = await preview(h);
    expect(shown.direction).toEqual({ notAdded: [], problems: [], entries: [{ document: SHARED, id: ID, title: "Named", before: ["first", "origin", "last"], after: ["first", ...after, "last"] }, { document: OWN, id: "b0000001", title: "Mine", before: ["origin"], after }] });
    expect(shown.applyAuthority).toBe(bare);
    expect(JSON.stringify({ ...shown, direction: null })).not.toMatch(/b0000001|Mine/u);
    await saveDirection(h.store, () => MINE_NAMED.replace("Mine", "Another"), MINE);
    expect(await finish(h, h.store, { applyAuthority: bare })).toEqual([]);
    expect([await savedDirection(h.store), await savedDirection(h.store, MINE)]).toEqual([NAMED, MINE_NAMED.replace("Mine", "Another")].map(text => text.replace(line("origin"), line(...after))));
  });

  it.each(DOCUMENT_STATES)("changes the project's order with that of the person who acts $state, which has a result of its own", async state => {
    const h = await prepare();
    await saveDirection(h.store, () => NAMED);
    const approved = await preview(h), store = await state.arrange(h.store, MINE_NAMED, "b0000001", MINE), notices = await finish(h, store, approved);
    expectSaid(state, notices, `${REPAIR} --personal`, "Your own direction document");
    if (state.says !== null) {
      expect(notices[0]).toContain("`arc entry edit <id> --in personal-direction --expected-version <version> --work <names>`");
      expect(notices[0]).not.toMatch(/project-direction|check origin`/u);
    }
    expect(await savedDirection(h.store)).toBe(NAMED.replace(line("origin"), line(...after)));
    if (state.state === "readable") expect(await savedDirection(h.store, MINE)).toBe(MINE_NAMED.replace(line("origin"), line(...after)));
  });

  it("changes a person's own order while the project's is in conflict, which the preview says of that one alone, and never another person's", async () => {
    const h = await prepare(), theirs = ownReference("alice"), [state] = DOCUMENT_STATES.filter(each => each.state === "in conflict");
    await state?.arrange(h.store, NAMED, ID);
    for (const document of [MINE, theirs]) await saveDirection(h.store, () => MINE_NAMED, document);
    expect((await preview(h)).direction).toMatchObject({ entries: [{ document: OWN }], problems: [{ document: SHARED }] });
    expect(await finish(h)).toEqual([expect.stringMatching(/^The project's direction document was not updated\. /u)]);
    expect([await savedDirection(h.store), await savedDirection(h.store, MINE), await savedDirection(h.store, theirs)]).toEqual([NAMED, MINE_NAMED.replace(line("origin"), line(...after)), MINE_NAMED]);
  });

  it.each([["preview", false], ["write", false], ["preview", true], ["write", true]] as const)("adds one read of each document and no other listing to its %s, with 1,000 shipped units as with 10, with a person's own order: %s", async (step, isBoth) => {
    const { few, many } = await readsAtBothSizes(async () => {
      const h = await prepare();
      await saveDirection(h.store, () => NAMED);
      if (isBoth) await saveDirection(h.store, () => MINE_NAMED, MINE);
      return { store: h.store, act: async store => {
        const { applyAuthority } = await preview(h);
        if (step === "write") { expect(await finish(h, store, { applyAuthority })).toEqual([]); return; }
        h.ctx.executor.store = store;
        await preview(h);
      } };
    });
    expect(many).toEqual(few);
    expect(few.following).toEqual(["list project-vector/direction", "read user-vector/direction"]);
  });
});
