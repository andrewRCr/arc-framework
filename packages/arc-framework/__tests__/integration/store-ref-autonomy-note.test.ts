/** what a session logs on a run, in real clones: each kind of note, the ask it can make, and who may write one */
import { rm } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { answerTo, ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { GIVEN, hearing, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { CLONE_IDS, newerBuild, newerGrant, put } from "../helpers/store/shared-errand.js";
import { composeBreakOut } from "../../src/lib/autonomy/break-out.js";
import { readLevelFacts } from "../../src/lib/autonomy/level-facts.js";
import { noteOnRun, type NoteResult } from "../../src/lib/autonomy/note.js";
import { AutonomyBreakOutRequestSchema, AutonomyNoteRequestSchema } from "../../src/lib/autonomy/note-request.js";
import { readAutonomySpan } from "../../src/lib/autonomy/span.js";
import { resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { writeAutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { MAX_AUTONOMY_ENTRY_CHARS } from "../../src/lib/store/kinds/autonomy-log/index.js";

const LEVEL = "**merge-ready autonomy (next stop: the merge ask) · commits and pushes held**";
const DECIDED = { kind: "provisional", text: "The order of groups was open.", undecided: "How groups are ordered.", chosen: "By path.", setAside: "By length." };
const ASK = { kind: "ask", stop: "gate", reason: "Three findings wait for an answer.", imposedBy: "arc", decision: true };
const FOUND = { found: "The fix needs a new column.", recommendation: "Leave the column out." };
const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;

const note = (errand: RunErrand, client: Client, request: object, changes?: Parameters<RunErrand["input"]>[1]) =>
  noteOnRun(errand.input(client, changes), AutonomyNoteRequestSchema.parse({ schemaVersion: 1, ...request }));
const breakOut = (errand: RunErrand, client: Client, request: object = FOUND) =>
  noteOnRun(errand.input(client), AutonomyBreakOutRequestSchema.parse({ schemaVersion: 1, ...request }));
function noted(result: NoteResult): Extract<NoteResult, { outcome: "noted" }> {
  if (result.outcome !== "noted") throw new Error(`Nothing was logged: ${JSON.stringify(result)}`);
  return result;
}
const commandsFor = (id: string, ...choices: string[]) => choices.map(choice => ({ choice, command: ["arc", "autonomy", "answer", id, choice, "--words", "-"] }));

describe("a note that asks nothing", () => {
  it.each<[what: string, request: object, entry: object]>([
    ["a signal", { kind: "signal", text: "A test changed too." }, { kind: "signal", text: "A test changed too." }],
    ["a reading", { kind: "reading", text: "Took files to mean files." }, { kind: "reading" }],
    ["a stall", { kind: "stall", text: "The host could not be read." }, { kind: "stall" }],
    ["a correction", { kind: "correction", text: "Fixed a failed check." }, { kind: "correction" }],
    ["a concern", { kind: "concern", text: "Each file is read twice.", route: "the project inbox" }, { kind: "concern", route: "the project inbox" }],
    ["a decision in files", { ...DECIDED, files: ["src/order.ts"] }, { ...DECIDED, files: ["src/order.ts"] }],
  ])("is one entry in the log, and gives its ID alone: %s", async (_what, request, entry) => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const wrote = watchBatches(a.store), result = noted(await note(errand, a, request));
    expect(result).toMatchObject({ report: "", waiting: [] });
    expect((await errand.entriesOf(a)).slice(1)).toEqual([expect.objectContaining({ type: "deviation", id: result.entry, ...entry })]);
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
  });
  it("stops nothing, and a concern is in the next ask with the route it proposes", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await note(errand, a, { kind: "concern", text: "Each file is read twice.", route: "the project inbox" });
    expect(await errand.standing(a)).toMatchObject({ owed: { unansweredStops: [], owedDecisions: [] }, release: { generation: GIVEN } });
    expect(noted(await note(errand, a, ASK)).report).toContain("- **Each file is read twice.** Proposed route: the project inbox");
  });
  it("names a decision's commit by its whole ID, and is turned down where this checkout has no such commit", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const before = await errand.stored(a);
    expect(await note(errand, a, { ...DECIDED, commit: "0123456789" })).toMatchObject({ outcome: "refused", reason: "no-such-commit", condition: expect.stringContaining("0123456789") });
    expect(await errand.stored(a)).toEqual(before);
    await note(errand, a, { ...DECIDED, commit: head.slice(0, 10) });
    expect(await errand.standing(a)).toMatchObject({ owed: { owedDecisions: [{ chosen: "By path.", setAside: "By length.", undecided: "How groups are ordered.", commit: head }] } });
  });
  it("carries out a reversal only where a person reversed that decision", async () => {
    const errand = await runErrand(), { h: { a } } = errand, made = { kind: "correction", text: "Ordered by length." };
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    const before = await errand.stored(a);
    // a correction that names no reversal is in no part of a report
    expect(await note(errand, a, { ...made, reverses: FIRST })).toMatchObject({ outcome: "refused", reason: "no-such-reversal" });
    expect(await errand.stored(a)).toEqual(before);
    await errand.add(a, SECOND, answerTo(FIRST, "reverse"));
    expect(await note(errand, a, { ...made, reverses: THIRD })).toMatchObject({ outcome: "refused", remedy: { text: expect.stringContaining(FIRST) } });
    await note(errand, a, { ...made, reverses: FIRST });
    expect(await errand.standing(a)).toMatchObject({ owed: { reversals: [{ of: FIRST, done: [{ text: "Ordered by length." }] }] } });
  });
  it("is turned down where it is too long for the log, with which text to shorten", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const before = await errand.stored(a), long = "x".repeat(MAX_AUTONOMY_ENTRY_CHARS);
    for (const [result, part] of [[await note(errand, a, { ...DECIDED, setAside: long, files: ["a.ts"] }), "setAside"], [await breakOut(errand, a, { ...FOUND, found: long }), "found"]] as const)
      expect(result).toMatchObject({ outcome: "refused", reason: "entry-too-long", remedy: { text: expect.stringContaining(`\`${part}\` (${MAX_AUTONOMY_ENTRY_CHARS} characters)`) } });
    expect(await errand.stored(a)).toEqual(before);
  });
});

describe("an ask that no boundary makes", () => {
  it("is logged as a stop at the current head, and gives what goes above it with its answers as commands", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    const { entry, report, waiting } = noted(await note(errand, a, ASK));
    expect((await errand.entriesOf(a)).at(-1)).toEqual({ id: entry, type: "stop", kind: "gate", boundary: null, reason: ASK.reason, level: "merge-ready", head, imposedBy: "arc", decision: true });
    expect(report.startsWith(`${LEVEL}\n\n**To confirm or reverse**\n\n1. **The order of groups was open.**`)).toBe(true);
    expect(report.endsWith("\n\n---")).toBe(true);
    // one reply can answer the ask and what leads it
    expect(waiting).toEqual([{ entry, about: ASK.reason, answers: commandsFor(entry, "go-on", "end") },
      { entry: FIRST, about: ENTRIES.provisional.text, answers: commandsFor(FIRST, "confirm", "reverse") }]);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", owed: { unansweredStops: [{ id: entry }] } });
  });
  it("says in the log that a yes releases its fixes, and takes that yes apart from a word to go on with none", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const { entry, report, waiting } = noted(await note(errand, a, { ...ASK, releasesFixes: true }));
    expect((await errand.entriesOf(a)).at(-1)).toEqual({ id: entry, type: "stop", kind: "gate", boundary: null, reason: ASK.reason, level: "merge-ready", head, imposedBy: "arc", decision: true, releasesFixes: true });
    expect(waiting).toEqual([{ entry, about: ASK.reason, answers: commandsFor(entry, "approve", "go-on", "end") }]);
    expect(report.endsWith("\n\n---")).toBe(true);
  });
  it("says above it which other stop still waits", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.breakOut);
    const { entry, report, waiting } = noted(await note(errand, a, ASK));
    expect(report).toContain("**Also waiting for your answer**\n\n- **Stopped:** Publication waits for a person.");
    expect(report).not.toContain(ASK.reason);
    expect(waiting.map(({ entry: id }) => id)).toEqual([entry, FIRST]);
  });
});

describe("a break-out", () => {
  it("is logged as one, and gives the whole ask", async () => {
    const errand = await runErrand(), { h: { a }, head } = errand;
    await errand.give(a);
    const { entry, report, waiting } = noted(await breakOut(errand, a, { ...FOUND, overlap: [{ workItem: "sort-exports", paths: ["src/order.ts"] }] }));
    expect(report.startsWith(`${LEVEL}\n\n**What stopped the run:** The fix needs a new column.\n\n**Overlap:** the work item \`sort-exports\` touches \`src/order.ts\` too.\n\n`
      + "**Recommended:** Leave the column out.\n\n")).toBe(true);
    expect(report).toContain("**Range:** no commits since");
    expect(report.slice(report.lastIndexOf("\n\n"))).toMatch(/^\n\n\*\*Question:\*\* Do you approve what is recommended above\? On a yes the run goes on under the same grant/u);
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ id: entry, type: "stop", kind: "break-out", boundary: null, head, imposedBy: "arc", decision: true,
      overlap: [{ workItem: "sort-exports", paths: ["src/order.ts"] }] });
    expect(waiting).toEqual([{ entry, about: FOUND.found, recommendation: FOUND.recommendation, answers: commandsFor(entry, "go-on", "end") }]);
  });
  it("comes back from its entry as it was asked, in any session, where what was found recommends something itself", async () => {
    const errand = await runErrand(), { h: { a } } = errand, found = "The review says:\n\nRecommended: add a column.", recommendation = "Leave it out.\n\nSort in memory.";
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.provisional);
    const { entry, report } = noted(await breakOut(errand, a, { found, recommendation })), log = await errand.text(a);
    const stop = (await errand.entriesOf(a)).find(({ id }) => id === entry), { state } = await errand.standing(a);
    if (stop?.type !== "stop" || stop.kind !== "break-out") throw new Error("The log holds no break-out");
    expect(stop).toMatchObject({ reason: found, recommendation });
    expect(report.startsWith(`${LEVEL}\n\n**To confirm or reverse**\n\n1. `)).toBe(true);
    const span = await readAutonomySpan({ exec: a.exec, checkoutRoot: a.root, log, spanStart: errand.head, baseBranch: "main" });
    expect(composeBreakOut(stop, state, { level: await readLevelFacts({ checkoutRoot: a.root, exec: a.exec }, state), log, span })).toBe(report);
  });
});

describe("who may write a note", () => {
  const SIGNAL = { kind: "signal", text: "A test changed too." };
  it("is no one on an Errand that never had a grant, which writes nothing and is told so", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    for (const result of [await note(errand, a, SIGNAL), await note(errand, a, ASK), await breakOut(errand, a)])
      expect(result).toMatchObject({ outcome: "refused", reason: "no-grant", condition: expect.stringContaining("tidy-imports has never had a grant") });
    expect(await errand.stored(a)).toEqual([null, null]);
  });
  it("is the same clone after the grant ended, at the level that applies then", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    await errand.add(a, FIRST, ENTRIES.ended);
    const { entry, report } = noted(await note(errand, a, ASK));
    expect(report.startsWith("**task autonomy (next stop: the end of this step)**")).toBe(true);
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ id: entry, level: "task" });
  });
  it("is not a clone that the standing grant does not name, until the grant has ended", async () => {
    const errand = await runErrand(), { h: { a, b } } = errand;
    await errand.give(a);
    await errand.share();
    const before = await errand.stored(b);
    for (const result of [await note(errand, b, SIGNAL), await breakOut(errand, b)])
      expect(result).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[0]),
        remedy: { text: expect.stringMatching(/\n1\. git fetch origin chore\/tidy-imports .*\n2\. arc autonomy set merge-ready --move$/u) } });
    expect(await errand.stored(b)).toEqual(before);
    await errand.add(a, FIRST, ENTRIES.ended);
    await errand.sync();
    noted(await note(errand, b, SIGNAL));
  });
  it("is no one while a newer build's grant can't be read, and is told to update", async () => {
    const errand = await runErrand(), { h: { a }, grant } = errand;
    await errand.give(a);
    await put(newerBuild(a), grant, newerGrant(3));
    expect(await note(errand, a, SIGNAL)).toMatchObject({ outcome: "refused", reason: "grant-unreadable", remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is not held up by an entry this build does not know, and the ask says that it can leave something out", async () => {
    const errand = await runErrand(), { h: { a }, log } = errand, newer = strangeEntry(FIRST, '{"type":"merge-word","head":"x"}');
    await errand.give(a);
    await put(a.store, log, `${await errand.text(a) ?? ""}\n${newer}`);
    expect(noted(await note(errand, a, ASK)).report).toContain("**This report can leave something out.**");
    expect(await errand.text(a)).toContain(newer);
    expect(await errand.standing(a)).toMatchObject({ owed: { status: "holds-unknown", known: { unansweredStops: [{ reason: ASK.reason }] } } });
  });
  it.each<[what: string, setup: (errand: RunErrand) => Promise<Parameters<RunErrand["input"]>[1]>, reason: string]>([
    ["a checkout with no Errand", async ({ h: { a } }) => { await rm(resolveWorktreeMarkerPath(a.root)); return {}; }, "no-errand"],
    ["another owner", () => Promise.resolve({ identity: SlugSchema.parse("sam") }), "other-owner"],
    ["another branch", async ({ h: { a } }) => { await a.exec("git", ["checkout", "-q", "-b", "side"]); return {}; }, "other-branch"],
  ])("is not %s", async (_what, setup, reason) => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const changes = await setup(errand), before = await errand.stored(a);
    expect(await note(errand, a, SIGNAL, changes)).toMatchObject({ outcome: "refused", reason });
    expect(await errand.stored(a)).toEqual(before);
  });
});

describe("a note and a change that arrives before it is written", () => {
  const SIGNAL = { kind: "signal", text: "A test changed too." };
  it("is written over what arrived, and its ask is about that as well", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    // both hold the log by now, so the store alone would merge the two and never say that the ask missed an entry
    const store = hearing(a.store, () => errand.add(a, FIRST, ENTRIES.provisional));
    const { report } = noted(await note(errand, a, ASK, { store }));
    expect(report).toContain("**To confirm or reverse**");
    expect((await errand.entriesOf(a)).map(({ type }) => type)).toEqual(["change", "deviation", "stop"]);
  });
  it("is not written where that change moved the run to another clone", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const store = hearing(a.store, async () => { await errand.give(a, { clone: CLONE_IDS[1], generation: FIRST }); });
    expect(await note(errand, a, SIGNAL, { store })).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[1]) });
    expect(await errand.entriesOf(a)).toHaveLength(2);
  });
  it("is not written where the grant alone changed, which a log written by itself has to notice too", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const store = hearing(a.store, async () => { await put(a.store, errand.grant, writeAutonomyGrant(errand.grantOf({ clone: CLONE_IDS[1] }))); });
    expect(await note(errand, a, SIGNAL, { store })).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[1]) });
    expect((await errand.entriesOf(a)).map(({ id }) => id)).toEqual([GIVEN]);
  });
  it("is given up after a second change, with nothing written", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a);
    const store = hearing(a.store, () => errand.add(a, FIRST, ENTRIES.signal), () => errand.add(a, SECOND, ENTRIES.signal), () => errand.add(a, THIRD, ENTRIES.signal));
    expect(await note(errand, a, SIGNAL, { store })).toMatchObject({ outcome: "refused", reason: "records-changed" });
    expect((await errand.entriesOf(a)).map(({ id }) => id)).toEqual([GIVEN, FIRST, SECOND]);
  });
});
