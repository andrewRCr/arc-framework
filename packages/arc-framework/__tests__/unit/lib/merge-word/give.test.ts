/** storing the approval an ask offered: one for each ask, at the head its answer left, and none that would count for nothing */
import { describe, expect, it } from "vitest";
import { giveMergeWord, type MergeWordGivePorts } from "../../../../src/lib/merge-word/give.js";
import { MergeWordGiveInputSchema, type MergeWordGiveInput } from "../../../../src/lib/merge-word/give-step.js";
import { readErrandLog } from "../../../../src/lib/merge-word/errand-log-read.js";
import type { StoreRefusal } from "../../../../src/lib/store/index.js";
import { addAutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { CLONE, commitOf, drawingFrom, errandLog, foreignEntry, MERGE_ENTRIES, OTHER_CLONE, WRITTEN_AT } from "../../../fixtures/merge-word-log.js";
import { baseCopyOf, HELD_ERRAND, loggedAs, passingReads } from "../../../fixtures/merge-word-offer.js";

const [FIRST, SECOND, THIRD, NEW] = ["11111111", "22222222", "33333333", "aaaaaaaa"] as const, HEAD = commitOf("a"), LATER = commitOf("b");
const { word, ending } = MERGE_ENTRIES;
/** what the ask went by, as an offer prints it once two asks are on record */
const input: MergeWordGiveInput = { schemaVersion: 1, ask: "findings", claim: { slug: HELD_ERRAND.slug, claimId: HELD_ERRAND.claimId, branch: HELD_ERRAND.branch },
  base: "main", method: "merge", policy: word.policy, terms: word.terms, endings: [FIRST, SECOND] };
const asked = errandLog([FIRST, ending], [SECOND, ending]), given = { ...word, endings: [FIRST, SECOND] };

/** run the step over a log held in memory, which the writer that makes real ones adds to */
async function give({ log = asked as string | null, head = HEAD, offer = {}, refusal = null as StoreRefusal | null, as = input, conflicts = false } = {}) {
  let content = log;
  const titles: string[] = [], targets: unknown[] = [];
  const append: MergeWordGivePorts["append"] = async (target, entry, title) => {
    targets.push(target);
    if (refusal !== null) return { status: "refused", refusal };
    const added = addAutonomyEntry(content, entry, { at: WRITTEN_AT, random: drawingFrom(NEW), title });
    if (added.status === "refused") return { status: "refused", refusal: { code: "endings-do-not-fit", class: "terminal", ...added } };
    content = added.log;
    titles.push(title);
    return { status: "ok", result: { id: added.id, written: { reference: loggedAs(null).observed.reference } as never } };
  };
  const read = loggedAs(log), observed = conflicts && read.observed.expected !== null
    ? { ...read.observed, expected: { ...read.observed.expected, conflicts: [read.observed.reference] } } : read.observed;
  const result = await giveMergeWord(as, { append, head: async () => head, offer: { ...passingReads(log), log: async () => ({ ...read, observed }), ...offer } });
  const reading = readErrandLog(content);
  return { result, titles, targets, content, entries: reading.status === "read" ? reading.entries : [] };
}
/** expect nothing written, for this reason */
async function expectNone(run: Parameters<typeof give>[0], code: string, reason: RegExp) {
  const { result, content } = await give(run);
  expect(result).toEqual({ state: "not-written", code, reason: expect.stringMatching(reason) });
  expect(content).toBe(run?.log === undefined ? asked : run.log);
}

describe("an approval whose answer is carried out", () => {
  it("is stored at the branch's head with all that the ask went by, against the log it was checked on", async () => {
    for (const head of [HEAD, LATER]) {
      const { result, entries, targets, titles } = await give({ head });
      expect(result).toEqual({ state: "written", word: NEW, head });
      expect(entries.at(-1)).toEqual({ ...given, clone: CLONE, head, id: NEW });
      expect(targets).toEqual([loggedAs(asked).observed]);
      expect(titles).toEqual(["Merge approved ahead with the review findings"]);
    }
  });
});

describe("a second run for one ask", () => {
  const stored = errandLog([FIRST, ending], [SECOND, ending], [THIRD, given]);
  it("gives the first approval back while the branch is where it was", async () => {
    const { result, content } = await give({ log: stored });
    expect(result).toEqual({ state: "already-written", word: THIRD, head: HEAD });
    expect(content).toBe(stored);
  });
  it("writes nothing at a later head, and says why", async () => {
    await expectNone({ log: stored, head: LATER }, "given-at-other-head", new RegExp(`stored at ${HEAD}, .* is at ${LATER} now`, "u"));
  });
  it("is not stopped by an approval that an earlier ask gave", async () => {
    const earlier = errandLog([FIRST, ending], [THIRD, { ...word, endings: [FIRST] }], [SECOND, ending]);
    expect((await give({ log: earlier })).result).toEqual({ state: "written", word: NEW, head: HEAD });
  });
});

describe("an approval that would count for nothing is not stored", () => {
  it("once the step is off on the base branch", async () => {
    await expectNone({ offer: { baseCopy: baseCopyOf("merge.given_ahead: false\n") } }, "step-off", /off on main now: merge\.given_ahead is 'false'/u);
  });
  it("once the checkout's base branch is another than the one it was given for", async () => {
    await expectNone({ as: { ...input, base: "develop" } }, "base-changed", /into develop, and branch\.base names main now/u);
  });
  it("where the log holds an ending the input does not list, whether an earlier approval of this ask stands there or not", async () => {
    for (const before of [[], [["44444444", given]]] as const) {
      await expectNone({ log: errandLog([FIRST, ending], [SECOND, ending], ...before, [THIRD, ending]) }, "unlisted-ending", /asked about the Errand again or took their approval back/u);
    }
  });
  it("where the log holds an entry of another clone", async () => {
    for (const theirs of [{ ...ending, clone: OTHER_CLONE }, { ...given, clone: OTHER_CLONE }]) {
      await expectNone({ log: errandLog([FIRST, ending], [SECOND, ending], [THIRD, theirs]) }, "other-clone", /another copy of the repository/u);
    }
  });
  it.each([["no Errand", null], ["the Errand under another claim", { ...HELD_ERRAND, claimId: "cd".repeat(16) }], ["another Errand", { ...HELD_ERRAND, slug: "other" }],
    ["the Errand on another branch", { ...HELD_ERRAND, branch: "fix/tidy-imports" }]])("where the checkout holds %s", async (_case, errand) => {
    await expectNone({ offer: { checkout: async () => ({ stateOffBranch: true, protection: "full", branch: "main", errand }) } }, "claim-not-held", /^This checkout holds/u);
  });
  it("where the log can't be read whole, has an open conflict, or lost an ending the input lists", async () => {
    await expectNone({ log: `${asked}\n${foreignEntry(THIRD, '{"type":"stop","kind":"design"}')}` }, "log-not-usable", /does not know/u);
    await expectNone({ log: `<!-- a note -->\n\n${asked}` }, "log-not-usable", /can't read/u);
    await expectNone({ conflicts: true }, "log-not-usable", /open conflict/u);
    await expectNone({ log: errandLog([FIRST, ending]) }, "missing-ending", /no longer holds every ask/u);
    await expectNone({ log: null }, "missing-ending", /no longer holds every ask/u);
  });
  it("where its list of asks no longer fits", async () => {
    const endings = Array.from({ length: 160 }, (_, index) => (index + 1).toString(16).padStart(8, "0"));
    await expectNone({ log: errandLog(...endings.map(id => [id, ending] as const)), as: { ...input, endings } }, "too-long-to-store", /160 asks/u);
  });
});

describe("an approval the store does not take", () => {
  const locked: StoreRefusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.", remedy: { text: "Retry." } };
  it("has the same step to run again where the log changed since it was checked", async () => {
    const { result } = await give({ refusal: { code: "version-conflict", class: "recoverable", records: [loggedAs(null).observed.reference], condition: "It changed.", remedy: { text: "Read it again." } } });
    expect(result).toMatchObject({ state: "not-written", code: "log-changed", reason: expect.stringMatching(/nothing was written/u),
      continuation: { argv: ["arc", "errand", "merge-word", "give", HELD_ERRAND.slug, "-", "--json"], stdin: input } });
  });
  it("fails on any other refusal and on a read that fails, and answers neither as a reason", async () => {
    await expect(give({ refusal: locked })).rejects.toMatchObject({ refusal: locked });
    await expect(give({ offer: { baseCopy: async () => ({ branch: "main", commit: HEAD, settings: { state: "unread", reason: "Cannot read it." } }) } })).rejects.toThrow("Cannot read it.");
  });
});

describe("the step's input", () => {
  const parses = (value: unknown) => MergeWordGiveInputSchema.safeParse(value).success;
  it("is exactly what an offer prints", () => {
    expect(parses(input)).toBe(true);
    for (const [name] of Object.entries(input)) expect([name, parses({ ...input, [name]: undefined })]).toEqual([name, false]);
    expect(parses({ ...input, head: HEAD })).toBe(false);
    expect(parses({ ...input, claim: { ...input.claim, uid: "1" } })).toBe(false);
  });
  it.each([["an ask that gives no merge", { ask: "other" }], ["a claim that is none", { claim: { ...input.claim, claimId: "abc" } }],
    ["a branch of another Errand", { claim: { ...input.claim, branch: "chore/other" } }], ["a branch that is none", { claim: { ...input.claim, branch: "" } }],
    ["a digest that is none", { terms: "sha256:abc" }], ["a policy that is none", { policy: "" }], ["a method that is none", { method: "fast" }],
    ["no ending", { endings: [] }], ["an ending that is none", { endings: ["xyz"] }], ["another version", { schemaVersion: 2 }]])("does not parse with %s", (_case, changed) => {
    expect(parses({ ...input, ...changed })).toBe(false);
  });
});
