/** a run's log in two clones: no entry is lost or changed on its way, both clones read the same from it, and a change to
 * the grant lands with its entry or not at all */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { answerTo, AT, drawing, ENTRIES, GRANT, HOSTILE_TEXT, logOf, strangeEntry, withEntry } from "../fixtures/autonomy-log.js";
import { wholeGrant } from "../fixtures/autonomy-grant.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";
import { descriptionOf, put, sharedErrand } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { readAutonomyLog } from "../../src/lib/autonomy/log-reading.js";
import { recordReferences, type Mutation, type Store } from "../../src/lib/store/index.js";
import { readStoredAutonomyGrant, writeAutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { addAutonomyEntry, MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { createProjectionFanOutDependencies } from "../../src/lib/store/projection/fan-out-binding.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { beginProjectionCommand } from "../../src/lib/store/projection/process-state.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";

const provenance = { verb: "user", lifecycleAction: "save" };
type Client = RefSyncFixture["a"];

/** an Errand two clones share, with ways to read and add to its log in either */
async function sharedLog() {
  const shared = await sharedErrand(), { h, owner } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  await shared.share();
  const held = async (store: Store): Promise<string | null> => {
    const read = await store.read({ reference: log });
    return read.status === "ok" ? read.result.content : null;
  };
  const add = async ({ store }: Client, ...entries: readonly (readonly [id: string, entry: AutonomyEntry])[]): Promise<void> => {
    const text = entries.reduce((before, [id, entry]) => withEntry(before, id, entry), await held(store));
    await put(store, log, text ?? "");
  };
  /** take each clone's changes to the other, and give the one log both then hold */
  const sync = async (): Promise<string> => {
    success(await h.a.store.push());
    const { pulls } = success(await h.b.store.pull());
    success(await h.b.store.push());
    success(await h.a.store.pull());
    expect(pulls.flatMap(({ notices }) => notices)).toEqual([]);
    const [first, second] = [success(await h.a.store.read({ reference: log })), success(await h.b.store.read({ reference: log }))];
    expect([first.conflicts, second.conflicts, second.content]).toEqual([[], [], first.content]);
    return first.content;
  };
  return { ...shared, log, held, add, sync };
}
const [FIRST, SECOND, THIRD, FOURTH, FIFTH, SIXTH] = ["11111111", "22222222", "33333333", "44444444", "55555555", "66666666"] as const;

describe("a log that two clones add to", () => {
  it("keeps each entry whole, one of the greatest length that holds the text of another among them", async () => {
    const { h, add, sync } = await sharedLog(), room = MAX_AUTONOMY_ENTRY_CHARS - (logOf([FIRST, answerTo(SECOND, "go-on", HOSTILE_TEXT)]).length - "## Log\n\n\n".length);
    const longest = answerTo(SECOND, "go-on", HOSTILE_TEXT + "x".repeat(room)), over = answerTo(SECOND, "go-on", `${HOSTILE_TEXT}${"x".repeat(room + 1)}`);
    expect(addAutonomyEntry(null, over, { at: AT, random: drawing(FIRST) })).toMatchObject({ status: "refused" });
    await add(h.a, [FIRST, longest]);
    const alone = (await sync()).trimEnd();
    await add(h.a, [FOURTH, ENTRIES.concern], [SECOND, ENTRIES.breakOut]);
    await add(h.b, [THIRD, ENTRIES.mergeAsk]);
    const text = await sync(), { entries, unknown } = parseAutonomyLog(text);
    expect(text.startsWith(alone)).toBe(true);
    expect(unknown).toEqual([]);
    expect(entries).toHaveLength(4);
    expect(entries).toEqual(expect.arrayContaining([{ ...longest, id: FIRST }, { ...ENTRIES.concern, id: FOURTH }, { ...ENTRIES.breakOut, id: SECOND }, { ...ENTRIES.mergeAsk, id: THIRD }]));
  });
  it("keeps the entries of both where each of them made the log", async () => {
    const { h, add, sync } = await sharedLog();
    await add(h.a, [SECOND, ENTRIES.given]);
    await add(h.b, [FIRST, ENTRIES.ended]);
    expect(readAutonomyLog(await sync())).toMatchObject({ status: "whole", showsGrant: true, endedGrants: [GRANT] });
  });
  it("owes an answer to the stop each of them left open, and an answer to one leaves the other", async () => {
    const { h, add, sync } = await sharedLog();
    await add(h.a, [SECOND, ENTRIES.breakOut]);
    await add(h.b, [FIRST, ENTRIES.suspension]);
    expect(readAutonomyLog(await sync())).toMatchObject({ status: "whole", unansweredStops: [{ id: FIRST }, { id: SECOND }] });
    await add(h.a, [THIRD, answerTo(FIRST, "resume")]);
    expect(readAutonomyLog(await sync())).toMatchObject({ unansweredStops: [{ id: SECOND }] });
  });
  it("lets the answers that both of them took to one question stand", async () => {
    const { h, add, sync } = await sharedLog();
    await add(h.a, [FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional]);
    await sync();
    await add(h.a, [THIRD, answerTo(FIRST)], [FOURTH, answerTo(SECOND, "confirm")]);
    await add(h.b, [FIFTH, { ...ENTRIES.end, to: FIRST }], [SIXTH, answerTo(SECOND, "reverse")]);
    expect(readAutonomyLog(await sync())).toMatchObject({ status: "whole", unansweredStops: [], owedDecisions: [], endedGrants: [GRANT],
      reversals: [{ of: SECOND, answers: [{ id: SIXTH }], done: [] }] });
  });
  it("takes another entry, and syncs it, while it holds one this build does not know", async () => {
    const { h, log, add, sync } = await sharedLog(), newer = strangeEntry(FIRST, '{"type":"merge-word","head":"x"}');
    await put(h.a.store, log, `## Log\n\n${newer}`);
    await sync();
    await add(h.b, [SECOND, ENTRIES.breakOut]);
    const text = await sync();
    expect(text).toContain(newer);
    expect(readAutonomyLog(text)).toMatchObject({ status: "holds-unknown", releases: "nothing", unknown: [{ id: FIRST }], known: { unansweredStops: [{ id: SECOND }] } });
  });
});

describe("a log and the files of a checkout", () => {
  afterEach(() => { beginProjectionCommand(); });
  it("lays none for it, and a write to it marks none as changed", async () => {
    beginProjectionCommand();
    const { h: { b, cloneB: checkout }, description, log } = await sharedLog(), store = withFanOut(b.store, createProjectionFanOutDependencies(checkout));
    const laid = async (): Promise<string[]> => (await readdir(join(checkout, ".arc/active"), { recursive: true })).filter(path => path.endsWith(".md"));
    const marked = async (): Promise<string[]> => {
      const read = await readProjectionIndex(await locateProjection(checkout, createProjectionEnginePorts(checkout)), true, { groups: "all" });
      if (read.kind !== "index") throw new Error("The checkout has no projection index");
      return Object.entries(read.index.entries).filter(([, entry]) => "changed" in entry && entry.changed).map(([path]) => path);
    };
    await configureEngineCheckout(checkout);
    expect(await startProjection({ checkout, store })).toMatchObject({ kind: "ready" });
    const files = await laid();
    expect(files).toEqual([join("in-flight", "errands", "tidy-imports", "errand-tidy-imports.md")]);

    for (const text of [logOf([FIRST, ENTRIES.given]), logOf([FIRST, ENTRIES.given], [SECOND, ENTRIES.breakOut])]) await put(store, log, text);
    expect(await marked()).toEqual([]);
    expect(await laid()).toEqual(files);
    // a new record's mark is set only as the command that wrote it ends
    for (const rebuildProjection of [false, true]) {
      await endProjection({ checkout, store });
      expect(await startProjection({ checkout, store, rebuildProjection })).toMatchObject({ kind: "ready" });
      expect(await marked()).toEqual([]);
      expect(await laid()).toEqual(files);
    }
    // the same kind of write marks the Errand's file where the record is laid in it
    await put(store, description, descriptionOf("Sort every import."));
    expect(await marked()).toEqual([expect.stringContaining("errand-tidy-imports.md")]);
    await endProjection({ checkout, store });
  });
});

describe("a change to a grant and its entry", () => {
  it("land in one batch, and neither lands where the other is refused", async () => {
    const { h: { a: { store } }, owner, grant, log, held } = await sharedLog();
    const change = (before: string | null, id: string, entry: AutonomyEntry) => addAutonomyEntry(before, entry, { at: AT, random: drawing(id) });
    const given = change(null, FIRST, ENTRIES.given);
    if (given.status === "refused") throw new Error(given.condition);
    const first = wholeGrant({ generation: given.id });
    const landed = success(await store.batch({ provenance, writes: [{ action: "put", reference: grant, content: writeAutonomyGrant(first), expected: null },
      { action: "put", reference: log, content: given.log, expected: null }] }));
    const [grantVersion, logVersion] = landed.writes.map(({ version }) => version ?? null);
    const standing = async () => ({ grant: success(await readStoredAutonomyGrant(store, owner)), log: await held(store) });
    const before = await standing();
    expect(before).toMatchObject({ grant: { status: "whole", grant: first }, log: given.log });

    const resumed = change(given.log, SECOND, ENTRIES.resumed);
    if (resumed.status === "refused") throw new Error(resumed.condition);
    const grantPut = { action: "put", reference: grant, content: writeAutonomyGrant(wholeGrant({ generation: resumed.id })), expected: grantVersion ?? null } satisfies Mutation;
    const logPut = { action: "put", reference: log, content: resumed.log, expected: logVersion ?? null } satisfies Mutation;
    // the store merges a log written over an older one, so the log is refused for an ID that repeats, and the grant for its version
    for (const [writes, refusal] of [[[grantPut, { ...logPut, content: `${resumed.log}\n${strangeEntry(FIRST, "{}")}` }], { code: "record-malformed", reference: log }],
      [[{ ...grantPut, expected: null }, logPut], { code: "version-conflict", records: [grant] }]] as const) {
      expect(await store.batch({ provenance, writes: [...writes] })).toMatchObject({ status: "refused", refusal });
      expect(await standing()).toEqual(before);
    }
    success(await store.batch({ provenance, writes: [grantPut, logPut] }));
    expect(await standing()).toMatchObject({ grant: { grant: { generation: SECOND } }, log: resumed.log });
  });
});
