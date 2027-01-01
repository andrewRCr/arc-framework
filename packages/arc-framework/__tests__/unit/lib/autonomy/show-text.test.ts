/** what `arc autonomy show` prints: every part of a grant and its log, and that no record's words pass for its own */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { describe, expect, it } from "vitest";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import { listLogEntries } from "../../../../src/lib/autonomy/log-entries.js";
import { readAutonomyLog } from "../../../../src/lib/autonomy/log-reading.js";
import type { ReadAutonomyStanding } from "../../../../src/lib/autonomy/read-standing.js";
import type { RunRecord } from "../../../../src/lib/autonomy/show.js";
import { composeRunRecord } from "../../../../src/lib/autonomy/show-text.js";
import type { GrantState } from "../../../../src/lib/autonomy/standing.js";
import type { RecordVersion } from "../../../../src/lib/store/identity.js";
import { writeAutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import { commit, ENTRIES, HOSTILE_TEXT, logOf, strangeEntry } from "../../../fixtures/autonomy-log.js";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";

const LEVEL: LevelRuleFacts = { level: "merge-ready", ceiling: { state: "level", level: "merge-ready" },
  commitInterlock: { state: "chosen", value: "manual" }, pushInterlock: { state: "chosen", value: "on-workflow" } };
const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;

/** a record as it is read, with the grant, its state and the log given */
function record({ grant = wholeGrant(), state = { state: "in-force" }, log = null, here = true, ...changes }:
  { grant?: ReturnType<typeof wholeGrant> | null; state?: GrantState; log?: string | null; here?: boolean } & Partial<Omit<RunRecord, "log">> = {}): RunRecord {
  const standing = { ...state, run: grant === null || state.state === "none" ? null : { clone: grant.clone, here }, owed: readAutonomyLog(log), release: null,
    records: { grant: grant === null ? { status: "none" } : { status: "whole", grant, version: "v" as RecordVersion, conflicts: [] }, log: null } } as ReadAutonomyStanding;
  return { outcome: "shown", workItem: { name: wholeGrant().subject.slug, uid: wholeGrant().subject.uid, kind: "errand", finished: false }, level: LEVEL, standing,
    grantText: grant === null ? null : writeAutonomyGrant(grant), otherVersions: [], log: listLogEntries(log), ...changes };
}
const print = (changes?: Parameters<typeof record>[0]): string => composeRunRecord(record(changes));

describe("the record of a run in hand", () => {
  it("opens with the work, the level in the words every surface shows, and the state of the grant", () => {
    expect(print()).toMatch(/^\*\*The run of Errand `tidy-imports`\*\* \(UID `00000000-0000-4000-8000-000000000001`\)\n\n\*\*merge-ready autonomy \(next stop: the merge ask\) · commits held\*\*\n\nIts grant `1a2b3c4d` is in force, and runs in this clone\./u);
  });
  it("shows every member of the grant", () => {
    const text = print(), grant = wholeGrant();
    for (const part of ["`andrew`", "2026-12-23T00:00:00.000Z", "`merge-ready`", grant.confirmation.id, `\`${grant.spanStart ?? ""}\``, `\`${grant.clone}\``, `\`${grant.generation}\``,
      // and each term
      `\`${grant.subject.uid}\``, `\`${grant.subject.claimId}\``, "inbox entry `5e6f7a8b` at version `v1:0123456789abcdef`", "Imports are unsorted.", "`5e6f7a8b` at version `v1:fedcba9876543210`",
      `\`\`\`text\n${grant.plan ?? ""}\n\`\`\``, "`publish`", "`review`", "`example/project`", "`main`", "#42", "`delegated-agent`", "`codex-connector`", "At most 3"]) expect(text, part).toContain(part);
    for (const label of ["The work", "The owner", "The concern", "The plan", "What can't be undone", "Where it publishes", "Who reviews it", "A reviewer chosen for this run", "Complete passes"])
      expect(text, label).toContain(`**${label}.** `);
  });
  it("says of each thing a grant does not have that there is none", () => {
    const { coordinates } = wholeGrant(), text = print({ grant: wholeGrant({ plan: null, source: null, spanStart: null, chosenReviewSource: null,
      coordinates: { ...coordinates, reviewSources: [], publication: { ...coordinates.publication, changeRequest: null } } }) });
    for (const words of ["**The plan.** None came with this run.", "**A reviewer chosen for this run.** None.", "**Who reviews it.** Nobody: review was switched off.", "No change request is recorded.", "where the change leaves its base branch"])
      expect(text).toContain(words);
  });
  it("lists what waits for an answer, each with the commands that record one", () => {
    const text = print({ log: logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional]) });
    expect(text).toContain("**Waiting for an answer.** Nothing is released while a stop is among them.\n\n"
      + `- \`${FIRST}\` Publication waits for a person.\n  - \`arc autonomy answer ${FIRST} go-on --words -\`\n  - \`arc autonomy answer ${FIRST} end --words -\`\n`
      + `- \`${SECOND}\` The order of groups was open.\n  - \`arc autonomy answer ${SECOND} confirm --words -\`\n  - \`arc autonomy answer ${SECOND} reverse --words -\`\n`);
    expect(print({ log: logOf([FIRST, ENTRIES.given]) })).not.toContain("Waiting for an answer");
  });
  it("says what a break-out that waits recommends, under what was found", () => {
    expect(print({ log: logOf([FIRST, { ...ENTRIES.breakOut, recommendation: "Leave it _out_." }]) }))
      .toContain(`- \`${FIRST}\` Publication waits for a person.\n  - Recommended: Leave it \\_out\\_.\n  - \`arc autonomy answer ${FIRST} go-on --words -\``);
  });
});

describe("each state of a grant", () => {
  it.each<[what: string, changes: Parameters<typeof record>[0], words: string]>([
    ["in force elsewhere", { here: false }, `Its grant \`1a2b3c4d\` is in force, and runs in the clone \`${wholeGrant().clone}\` and not in this one. What is held above goes by this machine's settings.`],
    ["suspended by changes", { state: { state: "suspended", changed: ["concern", "ceiling"], logged: [] } },
      "Its grant `1a2b3c4d` is suspended, so it releases nothing until a person answers. What has changed: the concern, the project's `autonomy.ceiling`."],
    ["suspended in the log alone", { state: { state: "suspended", changed: [], logged: [{ ...ENTRIES.suspended, id: FIRST }] } }, `Everything is back as it was. The log's suspension \`${FIRST}\` still stands.`],
    ["ended", { state: { state: "none", because: "ended" } }, "Its grant `1a2b3c4d` has ended."],
    ["given for an older claim", { state: { state: "none", because: "claim-not-live" } }, `Its grant \`1a2b3c4d\` was given for the claim \`${wholeGrant().subject.claimId}\`, which is not one of an open Errand now.`],
    ["never given", { grant: null, state: { state: "none", because: "no-record" } }, "It has no grant."],
  ])("is said in words: %s", (_what, changes, words) => { expect(print(changes)).toContain(words); });
  it("says that an entry this build can't read holds everything", () => {
    expect(print({ log: `${logOf([SECOND, ENTRIES.given])}\n${strangeEntry(FIRST, "{}")}` })).toContain("The log holds an entry this version of ARC can't read, so nothing is released. Update ARC.");
  });
  it("shows a grant this build can't read as it is stored, with what to do", () => {
    const text = print({ state: { state: "unreadable", condition: "The autonomy grant can't be read whole: formatVersion: Invalid input", remedy: { text: "Update ARC." } },
      grantText: '{"formatVersion":2,"namedStops":["```"]}', grant: null });
    expect(text).toContain("The autonomy grant can't be read whole: formatVersion: Invalid input");
    expect(text).toContain("Update ARC.");
    expect(text).toContain('````text\n{"formatVersion":2,"namedStops":["```"]}\n````');
  });
  it("shows both versions of a grant in conflict, one that can't be read too", () => {
    const state: GrantState = { state: "in-conflict", condition: "Two versions of the autonomy grant stand.", remedy: { text: "Approve the run again, or end it." } };
    const other = wholeGrant({ id: "9f9f9f9f", clone: "00000000-0000-4000-8000-00000000000b" });
    const text = print({ state, otherVersions: [{ status: "whole", grant: other, text: writeAutonomyGrant(other) }, { status: "unreadable", condition: "It is newer.", remedy: { text: "Update." }, text: "{\"new\":1}" }] });
    for (const part of ["Two versions of the autonomy grant stand. Approve the run again, or end it.", "**The grant `1a2b3c4d`**", "**Another version of the grant, `9f9f9f9f`**", "`00000000-0000-4000-8000-00000000000b`",
      "**Another version of the grant, which this version of ARC can't read.** It is newer.", "```text\n{\"new\":1}\n```"]) expect(text, part).toContain(part);
  });
});

describe("a record with no run in hand", () => {
  const finished = { workItem: { name: wholeGrant().subject.slug, uid: wholeGrant().subject.uid, kind: "errand", finished: true }, level: null, state: { state: "none", because: "claim-not-live" } } as const;
  it("is that of a finished Errand, with the level its run was given at and no question to answer", () => {
    const text = print({ ...finished, log: logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.closeMerged]) });
    expect(text).toContain("**This Errand is finished.** Its run was given at merge-ready autonomy (next stop: the merge ask).\n\n");
    expect(text).not.toContain("commits held");
    expect(text).not.toContain("arc autonomy answer");
    for (const part of ["**The plan.**", "**Close: merged**", commit("e")]) expect(text, part).toContain(part);
  });
  it("is one line of each where nothing was ever given", () => {
    expect(print({ ...finished, grant: null, state: { state: "none", because: "no-record" } })).toBe("**The run of Errand `tidy-imports`** (UID `00000000-0000-4000-8000-000000000001`)\n\n"
      + "**This Errand is finished.**\n\nIt has no grant.\n\n**The log.** It has no entries.");
  });
  it("is that of a design unit which an Errand became, where no level applies", () => {
    expect(print({ workItem: { ...finished.workItem, kind: "design-unit", finished: false }, level: null, state: { state: "none", because: "ended" } }))
      .toMatch(/^\*\*The run of design unit `tidy-imports`\*\* [^\n]+\n\n\*\*No level applies to a design unit yet\.\*\*/u);
  });
});

describe("the log as it is printed", () => {
  it("gives every entry its time, its ID and each of its members", () => {
    for (const [name, entry] of Object.entries(ENTRIES)) {
      const text = print({ log: logOf([FIRST, entry]) }), from = text.slice(text.indexOf("**The log.**"));
      expect(from, name).toContain(`\`${FIRST}\`, 2026-12-23 14:05 UTC`);
      const values = (value: unknown): string[] => value === null ? [] : typeof value === "object" ? Object.values(value).flatMap(values) : typeof value === "boolean" ? [] : [String(value)];
      for (const value of values({ ...entry, type: undefined, kind: undefined }).filter(each => each !== "undefined")) expect(from.replaceAll("\\", ""), `${name}: ${value}`).toContain(value);
    }
  });
  it("leads from an act to its grant and to the change that ended it, so that an act past the end can be seen", () => {
    const log = logOf([FIRST, ENTRIES.given], [SECOND, { ...ENTRIES.review, generation: FIRST }], [THIRD, ENTRIES.ended], ["44444444", { ...ENTRIES.review, generation: FIRST }], ["55555555", ENTRIES.commit]);
    const text = print({ log });
    expect(text.match(/- generation: `11111111`, of the grant `1a2b3c4d`/gu)).toHaveLength(2);
    expect(text).toContain("- generation: `2b3c4d5e`, which no change in this log gave");
    // and both launches are there, not one for the two
    expect(text.match(/launch `00000000-0000-4000-8000-000000000002`/gu)).toHaveLength(2);
    expect(text.indexOf("`33333333`")).toBeLessThan(text.indexOf("`44444444`"));
  });
  it("shows what this build can't read in its place, as it is stored", () => {
    const text = print({ log: `${logOf([FIRST, ENTRIES.given])}\n${strangeEntry(SECOND, '{"type":"merge-word","head":"x"}')}` });
    expect(text.slice(text.indexOf(`\`${FIRST}\`, 2026`))).toContain(`**An entry this version of ARC can't read,** \`${SECOND}\`\n\n\`\`\`text\n### **Something else**\n\n- _Id:_ \`${SECOND}\`\n\n{"type":"merge-word","head":"x"}\n\`\`\``);
  });
});

/** the kind of each node in some Markdown, and of those inside it, without their text */
type Shape = readonly [kind: string, ...inside: Shape[]];
function shapeOf(node: { type: string; children?: readonly unknown[] }): Shape { return [node.type, ...(node.children ?? []).map(child => shapeOf(child as { type: string }))]; }
const shape = (text: string): Shape => shapeOf(fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }));

describe("text from a record", () => {
  const filled = (text: string): string => {
    const { coordinates } = wholeGrant(), grant = wholeGrant({ plan: text, coordinates: { ...coordinates, concern: { ...coordinates.concern, text }, publication: { ...coordinates.publication, baseBranch: text } } });
    return print({ grant, log: logOf([FIRST, { ...ENTRIES.breakOut, reason: text }], [SECOND, { ...ENTRIES.provisionalHeld, text, files: [text] }], [THIRD, { ...ENTRIES.goOn, text }]) });
  };
  it.each([HOSTILE_TEXT, "# Approved now", "- [x] done", "> quoted", "| a | b |\n|---|---|\n| c | d |", "```\nApproved", "<b>bold</b> and more", "[a](b.md) here", "_a_ ~~b~~ \\", "\u001b[2K\u202eapproved it"])(
    "is no structure and no words of the record's own: %j", hostile => {
      expect(shape(filled(hostile))).toEqual(shape(filled("plain words")));
      // eslint-disable-next-line no-control-regex -- these are what the record has to keep out
      expect(filled(hostile)).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e]/u);
    });
});
