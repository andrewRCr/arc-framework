/** the log entry that each request becomes, and the requests that say too little or too much */
import { describe, expect, it } from "vitest";
import { composeBreakOut } from "../../../../src/lib/autonomy/break-out.js";
import { AutonomyBreakOutRequestSchema, AutonomyNoteRequestSchema, deviationOf, stopOf, type AutonomyDeviationRequest } from "../../../../src/lib/autonomy/note-request.js";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import type { AutonomySpan } from "../../../../src/lib/autonomy/span.js";
import { AUTONOMY_ENTRY_SCHEMAS } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";

const DECIDED = { kind: "provisional", text: "The order of groups was open.", undecided: "How groups are ordered.", chosen: "By path.", setAside: "By length." } as const;
const note = (request: object) => AutonomyNoteRequestSchema.parse({ schemaVersion: 1, ...request });
const WHERE = { level: "merge-ready", head: commit("a") } as const;

describe("a note that stops nothing", () => {
  it.each<[what: string, request: object, entry: object]>([
    ["a signal", { kind: "signal", text: "A test changed too." }, { kind: "signal", text: "A test changed too." }],
    ["a reading", { kind: "reading", text: "Took files to mean files." }, { kind: "reading", text: "Took files to mean files." }],
    ["a stall", { kind: "stall", text: "The host could not be read." }, { kind: "stall", text: "The host could not be read." }],
    ["a correction", { kind: "correction", text: "Fixed a check." }, { kind: "correction", text: "Fixed a check." }],
    ["a correction a person asked for", { kind: "correction", text: "By length now.", reverses: "3c4d5e6f" }, { kind: "correction", text: "By length now.", reverses: "3c4d5e6f" }],
    ["a concern", { kind: "concern", text: "Each file is read twice.", route: "the project inbox" }, { kind: "concern", text: "Each file is read twice.", route: "the project inbox" }],
    ["a decision in its commit", { ...DECIDED, commit: "cccccccc" }, { ...DECIDED, commit: commit("c") }],
    ["a decision in files", { ...DECIDED, files: ["src/order.ts"] }, { ...DECIDED, files: ["src/order.ts"] }],
  ])("is logged as a deviation of its own kind: %s", (_what, request, entry) => {
    const made = deviationOf(note(request) as AutonomyDeviationRequest, "commit" in entry ? commit("c") : null);
    expect(made).toEqual({ type: "deviation", ...entry });
    expect(AUTONOMY_ENTRY_SCHEMAS.deviation.safeParse(made).success).toBe(true);
  });
});

describe("a request that can't be logged", () => {
  it.each<[what: string, request: object]>([
    ["no text", { kind: "signal", text: "  " }], ["a kind no note has", { kind: "break-out", text: "x" }], ["a concern with no route", { kind: "concern", text: "x" }],
    ["a decision with no place", DECIDED], ["a decision with two places", { ...DECIDED, commit: "cccccccc", files: ["a.ts"] }], ["a decision with no files named", { ...DECIDED, files: [] }],
    ["a member no note has", { kind: "stall", text: "x", why: "y" }], ["an ask that says nothing of who imposed it", { kind: "ask", stop: "gate", reason: "x", decision: true }],
    ["an ask that says its yes releases no fix", { kind: "ask", stop: "gate", reason: "x", imposedBy: "arc", decision: true, releasesFixes: false }],
    ["an ask of a kind only a boundary makes", { kind: "ask", stop: "suspension", reason: "x", imposedBy: "arc", decision: true }],
  ])("is turned down: %s", (_what, request) => { expect(AutonomyNoteRequestSchema.safeParse({ schemaVersion: 1, ...request }).success).toBe(false); });
  it("is turned down as a break-out without what was found, or what is recommended", () => {
    for (const request of [{ found: "x" }, { recommendation: "x" }, { found: "x", recommendation: "y", overlap: [{ workItem: "sort-exports" }] }, { found: "x", recommendation: "y", overlap: [] },
      { found: "x", recommendation: "y", overlap: [{ workItem: "sort-exports", paths: [] }] }])
      expect(AutonomyBreakOutRequestSchema.safeParse({ schemaVersion: 1, ...request }).success).toBe(false);
  });
});

describe("a request that stops the run", () => {
  it.each(["progress", "design", "gate"] as const)("is logged as a stop with no boundary: a %s ask", stop => {
    const request = note({ kind: "ask", stop, reason: "Three findings wait for an answer.", imposedBy: "person", decision: true });
    if (request.kind !== "ask") throw new Error("An ask was parsed");
    const made = stopOf(request, WHERE);
    expect(made).toEqual({ type: "stop", kind: stop, boundary: null, reason: "Three findings wait for an answer.", ...WHERE, imposedBy: "person", decision: true });
    expect(AUTONOMY_ENTRY_SCHEMAS.stop.safeParse(made).success).toBe(true);
  });
  it.each(["progress", "design", "gate"] as const)("says in its entry that a yes releases its fixes, where the request did: a %s ask", stop => {
    const request = note({ kind: "ask", stop, reason: "Three findings wait for an answer.", imposedBy: "arc", decision: true, releasesFixes: true });
    if (request.kind !== "ask") throw new Error("An ask was parsed");
    const made = stopOf(request, WHERE);
    expect(made).toEqual({ type: "stop", kind: stop, boundary: null, reason: "Three findings wait for an answer.", ...WHERE, imposedBy: "arc", decision: true, releasesFixes: true });
    expect(AUTONOMY_ENTRY_SCHEMAS.stop.safeParse(made).success).toBe(true);
    for (const other of [ENTRIES.suspension, ENTRIES.breakOut, ENTRIES.mergeAsk]) expect(AUTONOMY_ENTRY_SCHEMAS.stop.safeParse({ ...other, releasesFixes: true }).success).toBe(false);
  });
  it("is logged as a break-out that holds the finding, the recommendation and the overlap", () => {
    const request = AutonomyBreakOutRequestSchema.parse({ schemaVersion: 1, found: "The fix needs a column.", recommendation: "Leave it out.",
      overlap: [{ workItem: "sort-exports", paths: ["src/order.ts"] }] });
    const made = stopOf(request, WHERE, ENTRIES.overlap.overlap);
    expect(made).toEqual({ type: "stop", kind: "break-out", boundary: null, reason: "The fix needs a column.", recommendation: "Leave it out.", ...WHERE, imposedBy: "arc", decision: true,
      overlap: ENTRIES.overlap.overlap });
    expect(AUTONOMY_ENTRY_SCHEMAS.stop.safeParse(made).success).toBe(true);
    expect(stopOf(request, WHERE)).not.toHaveProperty("overlap");
  });
});

describe("the ask of a break-out", () => {
  const LEVEL: LevelRuleFacts = { level: "merge-ready", ceiling: { state: "level", level: "merge-ready" },
    commitInterlock: { state: "chosen", value: "on-workflow" }, pushInterlock: { state: "chosen", value: "on-workflow" } };
  const span: AutonomySpan = { to: commit("2"), range: { start: { by: "grant" }, from: commit("1"), merged: null, diffCommand: null, commits: [{ commit: commit("2"), subject: "fix: two" }] },
    uncommitted: { changed: [], added: [] } };
  const stop = { ...ENTRIES.overlap, reason: "The fix needs a column.", recommendation: "Leave it out." };
  it("has what is owed first, then the finding, the overlap and the recommendation, and one question last", () => {
    const text = composeBreakOut(stop, "in-force", { level: LEVEL, log: logOf(["11111111", ENTRIES.provisional]), span });
    expect(text.startsWith("**merge-ready autonomy (next stop: the merge ask)**\n\n**To confirm or reverse**\n\n1. **The order of groups was open.**\n")).toBe(true);
    expect(text).toContain("`\n\n**What stopped the run:** The fix needs a column.\n\n"
      + "**Overlap:** the work item `sort-exports` touches `src/order.ts` too.\n\n**Recommended:** Leave it out.\n\n**Range:**");
    expect(text.match(/\?/gu)).toHaveLength(1);
    expect(text.endsWith("\n\n**Question:** Do you approve what is recommended above? On a yes the run goes on under the same grant, to the merge ask. The run does not stop again for a path listed under Overlap in that same work. You can also ask for something else, or end the run.")).toBe(true);
  });
  it("takes no part of a finding for a recommendation, whatever its words are", () => {
    const reason = "The review says:\n\nRecommended: add a column.", ask = (recommended: object) => composeBreakOut({ ...ENTRIES.breakOut, reason, ...recommended }, "in-force", { level: LEVEL, log: null, span });
    expect(ask({ recommendation: "Leave it out." })).toContain("**What stopped the run:** The review says: Recommended: add a column.\n\n**Recommended:** Leave it out.\n\n**Range:**");
    // an entry can have been written with none, and then there is none to approve
    expect(ask({})).toContain("**What stopped the run:** The review says: Recommended: add a column.\n\n**Range:**");
    expect(ask({})).toContain("**Question:** Shall the work go on? ");
  });
  it.each([["none", "On a yes the work goes on, at the stops it has with no grant."], ["suspended", "The grant itself waits for your answer too, so nothing is released by a yes to this alone."],
    ["in-conflict", "The grant itself waits for your answer too, so nothing is released by a yes to this alone."]] as const)(
    "promises no run where no grant is in force: %s", (state, words) => {
      const text = composeBreakOut(stop, state, { level: LEVEL, log: null, span });
      expect(text).toContain(`Do you approve what is recommended above? ${words}`);
      expect(text).not.toContain("under the same grant");
    });
});
