/** one answer about a grant: what has become of it, what changed, which clone runs it and what it releases here */
import { describe, expect, it } from "vitest";
import type { LiveErrand } from "../../../../src/lib/autonomy/coordinates.js";
import { readAutonomyLog } from "../../../../src/lib/autonomy/log-reading.js";
import { rankStanding, type AutonomyStanding } from "../../../../src/lib/autonomy/standing.js";
import { AUTONOMY_COORDINATES, type AutonomyCoordinate } from "../../../../src/lib/autonomy/terms.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../../src/lib/store/index.js";
import { readAutonomyGrant, type AutonomyGrant, type StoredAutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, ENTRIES, GRANT, logOf, strangeEntry, withEntry } from "../../../fixtures/autonomy-log.js";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";

const [FIRST, SECOND, THIRD, FOURTH] = ["11111111", "22222222", "33333333", "44444444"] as const;
const started = wholeGrant(), { clone, generation, coordinates } = started;
/** the same grant as one given on an open Errand, which came from no entry */
const given = wholeGrant({ source: null });
const entry = { entry: "5e6f7a8b", version: "v1:fedcba9876543210" }, linked = { entry: "6f7a8b9c", version: "v1:0011223344556677" };
const HERE = { clone, here: true }, ELSEWHERE = { clone, here: false }, RELEASED = { generation };

/** what a clone finds where nothing has changed since the grant was given */
const live = (changes: Partial<LiveErrand> = {}): LiveErrand => ({ claimId: started.subject.claimId, owner: "andrew", intent: "Imports are unsorted.",
  description: [entry], repository: "example/project", changeRequest: null, settings: { baseBranch: "main", reviewSources: ["delegated-agent"] },
  ceiling: { state: "level", level: "merge-ready" }, protection: "full", ...changes });

const version = RecordVersionSchema.parse("v1"), conflict = RecordReferenceSchema.parse({ kind: "work-item/conflict-record",
  owner: { type: "work-item", name: "tidy-imports", uid: started.subject.uid }, key: "clash" });
const stored = (grant: AutonomyGrant, conflicts: readonly (typeof conflict)[] = []): StoredAutonomyGrant => ({ status: "whole", grant, version, conflicts });
const unreadable = (conflicts: readonly (typeof conflict)[] = []): StoredAutonomyGrant => {
  const read = readAutonomyGrant(JSON.stringify({ ...started, formatVersion: 2 }));
  if (read.status === "whole") throw new Error("The newer grant was read");
  return { ...read, version, conflicts };
};

interface Evidence { grant?: StoredAutonomyGrant; log?: string | null; live?: LiveErrand | null; cloneId?: string | null }
/** rank a grant that stands unchanged in the clone that runs it, apart from what is given */
const rank = (evidence: Evidence = {}): AutonomyStanding => rankStanding({ grant: stored(given), live: live(), cloneId: clone, ...evidence,
  owed: readAutonomyLog(evidence.log ?? null) });
const suspended = (changed: readonly AutonomyCoordinate[], logged: readonly object[] = []) => ({ state: "suspended", changed, logged, release: null });
const IN_FORCE = { state: "in-force", run: HERE, release: RELEASED };
const suspension = (names: AutonomyCoordinate[], grant = GRANT): AutonomyEntry => ({ ...ENTRIES.suspended, coordinates: names, grant });

const elsewhere = (repository: string, baseBranch: string): Partial<LiveErrand> => ({ changeRequest: { repository, baseBranch } });
const settings = (changes: Partial<NonNullable<LiveErrand["settings"]>>): Partial<LiveErrand> =>
  ({ settings: { baseBranch: "main", reviewSources: ["delegated-agent"], ...changes } });
/** one change at a time, each with the one thing it changes */
const CHANGES: readonly (readonly [what: string, name: AutonomyCoordinate, change: Partial<LiveErrand>])[] = [
  ["another owner", "owner", { owner: "sam" }],
  ["a record with no owner", "owner", { owner: null }],
  ["another intent, where the grant was given on the open Errand", "concern", { intent: "Exports are unsorted." }],
  ["an entry linked", "concern", { description: [entry, linked] }],
  ["an entry edited", "concern", { description: [{ ...entry, version: linked.version }] }],
  ["an entry taken out", "concern", { description: [] }],
  ["an entry without an ID", "concern", { description: [{ ...entry, entry: null }] }],
  ["another repository", "publication", { repository: "example/fork" }],
  ["a remote that names no repository", "publication", { repository: null }],
  ["another base branch", "publication", settings({ baseBranch: "release" })],
  ["a change request in another repository", "publication", elsewhere("example/fork", "main")],
  ["a change request into another base branch", "publication", elsewhere("example/project", "release")],
  ["another review source", "review-sources", settings({ reviewSources: ["codex-pr"] })],
  ["a review source more", "review-sources", settings({ reviewSources: ["delegated-agent", "codex-pr"] })],
  ["no review source", "review-sources", settings({ reviewSources: [] })],
  ["a setting that lists no sources", "review-sources", settings({ reviewSources: null })],
  ["a lowered ceiling", "ceiling", { ceiling: { state: "level", level: "task" } }],
  ["a ceiling of no known level", "ceiling", { ceiling: { state: "no-grant", cause: "invalid", reason: "autonomy.ceiling: 'all' is not valid" } }],
  ["protection that is partial", "protection", { protection: "partial" }],
  ["protection of no known kind", "protection", { protection: "" }],
];

describe("a grant that nothing has changed since it was given", () => {
  it("is in force, and releases acts at its generation in the clone it names", () => {
    expect(rank()).toEqual({ ...IN_FORCE, owed: readAutonomyLog(null) });
    expect(rank({ grant: stored(started) })).toMatchObject(IN_FORCE);
  });
  it.each<[string, Record<string, unknown>]>([["another pass ceiling", { passCeiling: 9 }], ["another chosen source", { chosenReviewSource: null }], ["no plan", { plan: null }],
    ["one act fewer", { acts: ["publish"] }], ["no starting commit", { spanStart: null }]])("stays in force with %s, which is no coordinate", (_what, member) => {
    expect(rank({ grant: stored(wholeGrant({ source: null, ...member })) })).toMatchObject(IN_FORCE);
  });
  it("stays in force with its description in another order, as a sync can leave it", () => {
    const grant = stored(wholeGrant({ coordinates: { ...coordinates, concern: { ...coordinates.concern, description: [entry, linked] } } }));
    expect(rank({ grant, live: live({ description: [linked, entry] }) })).toMatchObject(IN_FORCE);
  });
  it("stays in force with its repository's name in other letter case, which names the same one", () => {
    expect(rank({ live: live({ repository: "Example/Project", ...elsewhere("EXAMPLE/project", "main") }) })).toMatchObject(IN_FORCE);
  });
  it("stays in force once it has opened a change request, whether or not the grant holds its number yet", () => {
    for (const changeRequest of [null, 42]) for (const recorded of [null, { repository: "example/project", baseBranch: "main" }]) {
      const publication = { ...coordinates.publication, changeRequest };
      expect(rank({ grant: stored(wholeGrant({ source: null, coordinates: { ...coordinates, publication } })), live: live({ changeRequest: recorded }) })).toMatchObject(IN_FORCE);
    }
  });
});

describe("a change to what the grant was given for", () => {
  it.each(CHANGES)("suspends it and is named: %s", (_what, name, change) => {
    expect(rank({ live: live(change) })).toMatchObject({ ...suspended([name]), run: HERE });
  });
  it("has a case above for each name there is, so that none is added without a reading of its own", () => {
    expect([...new Set(CHANGES.map(([, name]) => name))]).toEqual(AUTONOMY_COORDINATES);
  });
  it("suspends an Errand that had no entry, where one is linked", () => {
    const grant = stored(wholeGrant({ source: null, coordinates: { ...coordinates, concern: { ...coordinates.concern, description: [] } } }));
    expect(rank({ grant, live: live({ description: [] }) })).toMatchObject(IN_FORCE);
    expect(rank({ grant, live: live({ description: [linked] }) })).toMatchObject(suspended(["concern"]));
  });
  it("is no change where a start gave the grant and the intent alone differs, and is one where its entry was edited", () => {
    const grant = stored(started);
    expect(rank({ grant, live: live({ intent: "Anything else." }) })).toMatchObject(IN_FORCE);
    expect(rank({ grant, live: live({ description: [{ ...entry, version: linked.version }] }) })).toMatchObject(suspended(["concern"]));
  });
  it("counts the order of the review sources and a source listed twice", () => {
    const grant = stored(wholeGrant({ source: null, coordinates: { ...coordinates, reviewSources: ["delegated-agent", "codex-pr", "codex-pr"] } }));
    expect(rank({ grant, live: live(settings({ reviewSources: ["delegated-agent", "codex-pr", "codex-pr"] })) })).toMatchObject(IN_FORCE);
    for (const reviewSources of [["codex-pr", "delegated-agent", "codex-pr"], ["delegated-agent", "codex-pr"]])
      expect(rank({ grant, live: live(settings({ reviewSources })) })).toMatchObject(suspended(["review-sources"]));
  });
  it("names every one that changed, in the one order the names have", () => {
    expect(rank({ live: live({ ...settings({ baseBranch: "release", reviewSources: [] }), protection: "partial", owner: "sam", intent: "Exports.",
      ceiling: { state: "level", level: "task" } }) })).toMatchObject(suspended(AUTONOMY_COORDINATES));
  });
  it("names only the two settings where the project's configuration can't be read, and guesses at none of the rest", () => {
    expect(rank({ live: live({ settings: null, protection: "partial", ceiling: { state: "no-grant", cause: "unreadable", reason: "Unable to read arc-config.yml" } }) }))
      .toMatchObject(suspended(["ceiling", "protection"]));
  });
});

describe("a suspension already in the log", () => {
  const log = logOf([FIRST, suspension(["concern"])]);
  it("stands once everything is back as it was, and is given by its ID until a resume names it", () => {
    expect(rank({ log })).toMatchObject({ ...suspended([], [{ id: FIRST, coordinates: ["concern"] }]), run: HERE });
    expect(rank({ log: withEntry(log, SECOND, { ...ENTRIES.resumed, answers: FIRST }) })).toMatchObject(IN_FORCE);
  });
  it("is given beside what differs now", () => {
    expect(rank({ log, live: live({ owner: "sam" }) })).toMatchObject(suspended(["owner"], [{ id: FIRST, coordinates: ["concern"] }]));
  });
  it("is not settled by an answer, by a resume of another one or by a suspension of its own after it", () => {
    for (const other of [answerTo(FIRST, "resume"), { ...ENTRIES.resumed, answers: THIRD }]) expect(rank({ log: withEntry(log, SECOND, other) })).toMatchObject(suspended([], [{ id: FIRST }]));
    const twice = withEntry(log, SECOND, suspension(["owner"]));
    expect(rank({ log: withEntry(twice, THIRD, { ...ENTRIES.resumed, answers: SECOND }) })).toMatchObject(suspended([], [{ id: FIRST }]));
  });
  it("says nothing about a grant it does not name", () => {
    expect(rank({ log: logOf([FIRST, suspension(["concern"], "0f0f0f0f")]) })).toMatchObject(IN_FORCE);
  });
});

describe("no grant", () => {
  const ended = logOf([FIRST, ENTRIES.ended]), none = (because: string) => ({ state: "none", because, run: null, release: null });
  it("is the answer where no record holds one, and what the log owes is still given", () => {
    expect(rank({ grant: { status: "none" }, log: logOf([FIRST, ENTRIES.breakOut]), live: null })).toMatchObject({ ...none("no-record"), owed: { unansweredStops: [{ id: FIRST }] } });
  });
  it("is what an end in the log leaves of the grant it names, whichever version of that grant the store kept", () => {
    for (const end of [ENTRIES.ended, ENTRIES.end]) for (const grant of [given, wholeGrant({ generation: FOURTH }), wholeGrant({ clone: "00000000-0000-4000-8000-00000000000f" })])
      expect(rank({ grant: stored(grant), log: logOf([FIRST, end]) })).toMatchObject(none("ended"));
    expect(rank({ log: logOf([FIRST, { ...ENTRIES.ended, grant: "0f0f0f0f" }]) })).toMatchObject(IN_FORCE);
  });
  it("is what is left of an ended grant that had also been suspended, or whose Errand changed since", () => {
    expect(rank({ log: withEntry(ended, SECOND, suspension(["owner"])), live: live({ owner: "sam" }) })).toMatchObject(none("ended"));
  });
  it("is the answer under any claim but the one it was given for, and once no Errand is open", () => {
    expect(rank({ live: live({ claimId: "cd".repeat(16), owner: "sam" }) })).toMatchObject(none("claim-not-live"));
    expect(rank({ live: null })).toMatchObject(none("claim-not-live"));
  });
});

describe("a grant that stands and can't be used", () => {
  const ended = logOf([FIRST, ENTRIES.ended]);
  it("is in conflict where a sync kept two versions, releases nothing and says how to go on", () => {
    const standing = rank({ grant: stored(given, [conflict]) });
    expect(standing).toMatchObject({ state: "in-conflict", run: HERE, release: null, condition: expect.stringContaining("Two versions of the autonomy grant") });
    expect(standing.state === "in-conflict" ? standing.remedy.text : "").toMatch(/arc autonomy set merge-ready.*arc autonomy set task/u);
  });
  it("is unreadable where this build can't read it whole, releases nothing and says to update", () => {
    expect(rank({ grant: unreadable() })).toMatchObject({ state: "unreadable", run: null, release: null, condition: expect.stringContaining("formatVersion"),
      remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
  });
  it("is unreadable where it is in conflict as well", () => { expect(rank({ grant: unreadable([conflict]) })).toMatchObject({ state: "unreadable" }); });
  it("is neither ended nor another claim's while it is in conflict or unreadable, whatever else changed", () => {
    for (const evidence of [{ log: ended }, { live: null }, { live: live({ claimId: "cd".repeat(16) }) }, { live: live({ owner: "sam" }) }]) {
      expect(rank({ grant: stored(given, [conflict]), ...evidence })).toMatchObject({ state: "in-conflict" });
      expect(rank({ grant: unreadable(), ...evidence })).toMatchObject({ state: "unreadable" });
    }
  });
});

describe("the clone that runs a grant", () => {
  it("is the one the grant names, and any other reads the same state and releases nothing", () => {
    for (const cloneId of ["00000000-0000-4000-8000-00000000000f", null]) {
      expect(rank({ cloneId })).toMatchObject({ state: "in-force", run: ELSEWHERE, release: null });
      expect(rank({ cloneId, live: live({ owner: "sam" }) })).toMatchObject({ ...suspended(["owner"]), run: ELSEWHERE });
      expect(rank({ cloneId, grant: stored(given, [conflict]) })).toMatchObject({ state: "in-conflict", run: ELSEWHERE, release: null });
    }
  });
});

describe("a log with an entry this build does not know", () => {
  const unknown = (id: string, known: AutonomyEntry): string => `${logOf([id, known])}\n${strangeEntry(FOURTH, '{"type":"merge-word"}')}`;
  it("releases nothing, and leaves the state as the entries it does know have it", () => {
    expect(rank({ log: unknown(FIRST, ENTRIES.given) })).toMatchObject({ state: "in-force", run: HERE, release: null, owed: { status: "holds-unknown", unknown: [{ id: FOURTH }] } });
    expect(rank({ log: unknown(FIRST, ENTRIES.ended) })).toMatchObject({ state: "none", because: "ended", release: null });
    expect(rank({ log: unknown(FIRST, suspension(["owner"])) })).toMatchObject(suspended([], [{ id: FIRST }]));
  });
});

it("gives no generation before its caller has found out that there is one to act under", () => {
  const standing = rank({ live: live({ owner: "sam" }) });
  // @ts-expect-error a caller has to handle an answer that releases nothing first
  expect(() => standing.release.generation).toThrow(TypeError);
});
