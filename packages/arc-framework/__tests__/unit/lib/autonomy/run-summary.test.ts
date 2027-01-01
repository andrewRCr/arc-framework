/** a run in short: its level, its grant's state where it can't be used and what is owed, the same in words and in data */
import { describe, expect, it } from "vitest";
import type { LiveErrand } from "../../../../src/lib/autonomy/coordinates.js";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import { readAutonomyLog } from "../../../../src/lib/autonomy/log-reading.js";
import { briefRun, composeRunSummary, RunSummarySchema, type RunSummary } from "../../../../src/lib/autonomy/run-summary.js";
import { rankStanding } from "../../../../src/lib/autonomy/standing.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../../src/lib/store/index.js";
import { readAutonomyGrant, type StoredAutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import { answerTo, ENTRIES, HOSTILE_TEXT, logOf, strangeEntry } from "../../../fixtures/autonomy-log.js";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";

const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;
const given = wholeGrant({ source: null }), { clone, subject } = given, OTHER = "00000000-0000-4000-8000-00000000000b";
const version = RecordVersionSchema.parse("v1");
const stored: StoredAutonomyGrant = { status: "whole", grant: given, version, conflicts: [] };
const conflict = RecordReferenceSchema.parse({ kind: "work-item/conflict-record", owner: { type: "work-item", name: "tidy-imports", uid: subject.uid }, key: "clash" });
const live: LiveErrand = { claimId: subject.claimId, owner: "andrew", intent: "Imports are unsorted.", description: [{ entry: "5e6f7a8b", version: "v1:fedcba9876543210" }],
  repository: "example/project", changeRequest: null, settings: { baseBranch: "main", reviewSources: ["delegated-agent"] },
  ceiling: { state: "level", level: "merge-ready" }, protection: "full" };
const open: Omit<LevelRuleFacts, "level"> = { ceiling: { state: "level", level: "merge-ready" }, commitInterlock: { state: "chosen", value: "on-workflow" },
  pushInterlock: { state: "chosen", value: "on-workflow" } };
const ACTS = ["commit", "push", "publish", "review", "base-merge"];

interface Found { grant?: StoredAutonomyGrant; log?: string | null; live?: Partial<LiveErrand>; cloneId?: string; settings?: Partial<typeof open> }
/** the summary of a run that stands unchanged in its own clone and is held by nothing, apart from what is given */
function summarize({ grant = stored, log = null, live: changes = {}, cloneId = clone, settings = {} }: Found = {}): RunSummary | null {
  const standing = rankStanding({ grant, owed: readAutonomyLog(log), live: { ...live, ...changes }, cloneId });
  const summary = composeRunSummary({ standing: { ...standing, records: { grant, log: null } }, settings: { ...open, ...settings } });
  return summary === null ? null : RunSummarySchema.parse(summary);
}
const LEVEL = "merge-ready autonomy (next stop: the merge ask)", TASK = "task autonomy (next stop: the end of this step)";
const NOTHING_OWED = { stops: [], decisions: [], unread: 0 };

describe("the line", () => {
  it("is the level alone where a grant is in force and nothing holds it", () => {
    expect(summarize()).toEqual({ text: LEVEL, state: "in-force", level: "merge-ready", run: { clone, here: true }, changed: [], held: [], owed: NOTHING_OWED });
  });

  it("says what a setting holds, and the data names each act that the setting stops", () => {
    expect(summarize({ settings: { commitInterlock: { state: "chosen", value: "manual" } } })).toMatchObject({ text: `${LEVEL} · commits held`, state: "in-force", held: ["commit"] });
    expect(summarize({ settings: { pushInterlock: { state: "chosen", value: "manual" } } })).toMatchObject({ text: `${LEVEL} · pushes held`, held: ["push", "publish"] });
  });

  it("says that a suspended grant releases nothing, and what has changed", () => {
    const suspended = summarize({ live: { protection: "partial", owner: "sam" } });
    expect(suspended).toMatchObject({ state: "suspended", level: "merge-ready", changed: ["owner", "protection"], held: ACTS,
      text: `${LEVEL} · suspended, so nothing is released until a person answers (changed: the Errand's owner, the project's branch.protection)` });
  });

  it("names the log's suspension where everything is back as it was", () => {
    expect(summarize({ log: logOf([FIRST, ENTRIES.suspended]) })).toMatchObject({ state: "suspended", changed: [], held: ACTS,
      text: `${LEVEL} · suspended, so nothing is released until a person answers (all is as it was, and ${FIRST} in the log still suspends it)` });
  });

  it("says that a grant in conflict releases nothing, and how to settle it", () => {
    const clash = summarize({ grant: { ...stored, conflicts: [conflict] } });
    expect(clash).toMatchObject({ state: "in-conflict", level: "merge-ready", run: { clone, here: true }, held: ACTS });
    expect(clash?.text).toMatch(new RegExp(`^${LEVEL.replace(/[()]/gu, "\\$&")} · in conflict, so nothing is released until a person answers\\. Two versions of .* arc autonomy set task in any clone\\.`, "u"));
  });

  it("names no level for a grant it can't read, and says what to do", () => {
    const read = readAutonomyGrant(JSON.stringify({ ...given, formatVersion: 2 }));
    if (read.status === "whole") throw new Error("The newer grant was read");
    const unread = summarize({ grant: { ...read, version, conflicts: [] } });
    expect(unread).toMatchObject({ state: "unreadable", level: null, run: null, held: ACTS, owed: NOTHING_OWED });
    expect(unread?.text).toMatch(/^level unknown · the autonomy grant can't be read, so nothing is released\. `The autonomy grant can't be read whole: .*` If a newer ARC build wrote the autonomy grant, update this checkout's ARC CLI/u);
  });

  it("names the clone that has the run where it is another one, beside what has become of the grant", () => {
    const elsewhere = { run: { clone, here: false }, held: ACTS }, there = `runs in the clone ${clone} and not in this one, where nothing is released`;
    expect(summarize({ cloneId: OTHER })).toMatchObject({ ...elsewhere, state: "in-force", text: `${LEVEL} · ${there}` });
    expect(summarize({ cloneId: OTHER, live: { protection: "partial" } })).toMatchObject({ ...elsewhere, state: "suspended",
      text: `${LEVEL} · suspended, so nothing is released until a person answers (changed: the project's branch.protection) · ${there}` });
  });

  it("shows the level that applies under a lowered ceiling", () => {
    const ceiling = { state: "level", level: "task" } as const;
    expect(summarize({ live: { ceiling }, settings: { ceiling } })?.text).toBe(`${TASK} · merge-ready autonomy held (autonomy.ceiling is task)`
      + " · suspended, so nothing is released until a person answers (changed: the project's autonomy.ceiling)");
  });

  it("is always one line", () => {
    for (const found of [{}, { live: { protection: "partial" } }, { cloneId: OTHER }, { grant: { ...stored, conflicts: [conflict] } }]) expect(summarize(found)?.text).not.toContain("\n");
    expect(composeRunSummary({ unread: { condition: "One.\nTwo.", remedy: { text: "Three.\nFour." } } })?.text).not.toContain("\n");
  });
});

describe("what is owed", () => {
  it("follows by ID, each stop with its reason and each decision with its text", () => {
    const log = logOf([FIRST, ENTRIES.given], [SECOND, ENTRIES.overlap], [THIRD, ENTRIES.provisional], ["44444444", ENTRIES.mergeAsk]);
    expect(summarize({ log })).toMatchObject({ state: "in-force", owed: { stops: [SECOND, "44444444"], decisions: [THIRD], unread: 0 }, text: [LEVEL,
      "Stops with no answer, and nothing is released before each has one:", `- ${SECOND} (break-out): \`Publication waits for a person.\``,
      "- 44444444 (merge): `Publication waits for a person.`",
      "Provisional decisions to confirm or reverse, and no merge goes ahead before then:", `- ${THIRD}: \`The order of groups was open.\``].join("\n") });
  });

  it("is gone once it has its answer", () => {
    const log = logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional], [THIRD, answerTo(FIRST)], ["44444444", answerTo(SECOND, "confirm")]);
    expect(summarize({ log })).toMatchObject({ text: LEVEL, owed: NOTHING_OWED });
  });

  it("is still shown once the grant has ended, and where there never was one", () => {
    const owed = logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.ended]);
    const text = `${TASK} · no grant stands\nStops with no answer, and nothing is released before each has one:\n- ${FIRST} (break-out): \`Publication waits for a person.\``;
    expect(summarize({ log: owed })).toEqual({ text, state: "none", level: "task", run: null, changed: [], held: ACTS, owed: { stops: [FIRST], decisions: [], unread: 0 } });
    expect(summarize({ grant: { status: "none" }, log: owed })?.text).toBe(text);
  });

  it("is nothing to show where no grant stands and nothing is owed", () => {
    expect(summarize({ grant: { status: "none" } })).toBeNull();
    expect(summarize({ log: logOf([FIRST, ENTRIES.given], [SECOND, ENTRIES.ended]) })).toBeNull();
    expect(summarize({ live: { claimId: "cd".repeat(16) } })).toBeNull();
  });

  it("can be more than is listed where the log holds an entry it does not know", () => {
    const log = logOf([FIRST, ENTRIES.breakOut]) + strangeEntry(SECOND, "{\"type\":\"later\"}"), more = `the log holds 1 entry that this version of ARC can't read (${SECOND}), so nothing is released and more can be owed. If a newer ARC build wrote the autonomy log, `;
    const inForce = summarize({ log });
    expect(inForce).toMatchObject({ state: "in-force", held: ACTS, owed: { stops: [FIRST], decisions: [], unread: 1 } });
    expect(inForce?.text.split("\n")[0]).toContain(`${LEVEL} · ${more}`);
    const none = summarize({ grant: { status: "none" }, log: logOf([FIRST, ENTRIES.given]) + strangeEntry(SECOND, "no object") });
    expect(none).toMatchObject({ state: "none", owed: { stops: [], decisions: [], unread: 1 } });
    expect(none?.text).toContain(`${TASK} · no grant stands · ${more}`);
  });

  it("can't pass for the text around it, whatever a record says", () => {
    const log = logOf([FIRST, { ...ENTRIES.breakOut, reason: `${HOSTILE_TEXT}\`\`\`\u202e` }], [SECOND, { ...ENTRIES.provisional, text: HOSTILE_TEXT }]);
    const lines = summarize({ log })?.text.split("\n") ?? [];
    expect(lines).toHaveLength(5);
    expect(lines[2]).toMatch(/^- 11111111 \(break-out\): (`+) ### .*\\u\{202e\} \1$/u);
    expect(lines[4]).toMatch(/^- 22222222: (`+) ### .* \1$/u);
  });
});

describe("the short form", () => {
  const brief = (log: string): string => { const run = summarize({ log }); return run === null ? "" : briefRun(run); };
  it("keeps the line and counts what is owed", () => {
    expect(brief(logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional], [THIRD, ENTRIES.provisional])))
      .toBe(`${LEVEL}\nOwed an answer: 1 stop and 2 provisional decisions. Nothing is released while a stop is among them.`);
  });
  it("says what a decision alone holds, and nothing more than the line where nothing is owed", () => {
    expect(brief(logOf([SECOND, ENTRIES.provisional]))).toBe(`${LEVEL}\nOwed an answer: 1 provisional decision. No merge goes ahead before then.`);
    expect(brief(logOf())).toBe(LEVEL);
  });
});

it("says of records that can't be read that nothing is released, and how to go on", () => {
  expect(composeRunSummary({ unread: { condition: "The object is gone.", remedy: { text: "Fetch it, then retry." } } })).toEqual({
    text: "level unknown · the autonomy records can't be read, so nothing is released. `The object is gone.` Fetch it, then retry.",
    state: "unreadable", level: null, run: null, changed: [], held: ACTS, owed: null });
});
