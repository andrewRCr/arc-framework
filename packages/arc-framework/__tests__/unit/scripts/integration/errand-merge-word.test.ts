/** a merge that goes by an approval given ahead: what it finds in the Errand's log, and that it never sends one without it */
import { describe, expect, it } from "vitest";
import { ErrandMergeResultSchema, mergeErrand, type ErrandMergeResult } from "../../../../src/scripts/integration/errand-merge.js";
import type { ErrandWordLog } from "../../../../src/scripts/integration/errand-merge-word-log.js";
import type { GivenAheadMergeDependencies } from "../../../../src/scripts/integration/errand-merge-word.js";
import { commitOf, errandLog, foreignEntry, OTHER_CLONE } from "../../../fixtures/merge-word-log.js";
import { again, printed } from "../../../helpers/approved-errand.js";
import { failing, oid } from "../../../helpers/approved-merge.js";
import { ENDING, ending, givenAheadErrand, LATER, readLog, standing, WORD, word } from "../../../helpers/given-ahead-errand.js";

const untouched = { locked: true, merged: false, lifts: 0, merges: 0 };
const ask = ["arc", "errand", "merge-word", "ask", "example", "--at", "other", "--json"];
const conditionsOf = (result: ErrandMergeResult): { condition: string; reason: string }[] => "conditions" in result ? result.conditions : [];

describe("a log in which no approval stands", () => {
  it("has the merge asked for where the log holds no approval, and sends nothing", async () => {
    const { host, merge } = givenAheadErrand(readLog(null)), result = await merge();
    expect(result).toMatchObject({ state: "approval-needed", nextAction: "request-approval",
      conditions: [{ condition: "word", reason: "no-word", detail: expect.stringContaining("no merge approval given ahead") }],
      coordinates: { observedTarget: null, observedBaseOid: null } });
    expect(printed(result)).toEqual({ invariant: expect.any(String), text: expect.any(String), argv: ask });
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(host).toMatchObject({ ...untouched, verdicts: 0 });
  });

  it.each([
    { name: "an ending it does not list", log: errandLog([ENDING, ending], [WORD, word], [LATER, ending]), failed: ["unlisted-ending"] },
    { name: "another head", log: errandLog([ENDING, ending], [WORD, { ...word, head: commitOf("9") }]), failed: ["other-head"] },
    { name: "another branch", log: errandLog([ENDING, ending], [WORD, { ...word, branch: "chore/other" }]), failed: ["other-branch"] },
    { name: "another base branch", log: errandLog([ENDING, ending], [WORD, { ...word, base: "release" }]), failed: ["other-base"] },
    { name: "another clone", log: errandLog([ENDING, ending], [WORD, { ...word, clone: OTHER_CLONE }]), failed: ["other-clone"] },
    { name: "two parts of the rule at once", log: errandLog([ENDING, ending], [WORD, { ...word, head: commitOf("9") }], [LATER, ending]),
      failed: ["unlisted-ending", "other-head"] },
  ])("names $name, each part as an entry of its own, and sends nothing", async ({ log, failed }) => {
    const { host, merge } = givenAheadErrand(readLog(log)), result = await merge();
    expect(result).toMatchObject({ state: "approval-needed", nextAction: "request-approval" });
    expect(conditionsOf(result)).toEqual(failed.map(reason => ({ condition: "word", reason, detail: expect.any(String) })));
    expect(printed(result).argv).toEqual(ask);
    expect(host).toMatchObject(untouched);
  });
});

describe("a log in which an approval stands", () => {
  it("stops before the lock is lifted and sends nothing, since no build checks the conditions yet", async () => {
    const { host, request, merge } = givenAheadErrand(), result = await merge();
    expect(ErrandMergeResultSchema.parse(result)).toMatchObject({ state: "conditions-unread", nextAction: "retry",
      conditions: [{ condition: "conditions", reason: "not-built", detail: expect.any(String), repair: expect.any(String) }],
      coordinates: { observedTarget: request.approvedTarget, observedBaseOid: expect.any(String) },
      approvalAskedAgain: { status: "observed", value: 0, changed: [] } });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject({ ...untouched, verdicts: 1 });
  });
});

describe("a log that can't be gone by", () => {
  const unknown = foreignEntry(LATER, '{"type":"stop","kind":"design"}'), malformed = foreignEntry("not-an-id", JSON.stringify(ending));
  const beside = (entry: string): string => `${standing}\n${entry}`;
  const unreadRow = (name: string, log: ErrandWordLog, reasons: string[], says: string, repair: string) => ({ name, log, reasons, says, repair });

  it.each([
    unreadRow("an entry this build does not know", readLog(beside(unknown)), ["unknown-entry"], LATER, "update this checkout's ARC CLI"),
    unreadRow("a malformed entry", readLog(beside(malformed)), ["malformed-entry"], "Something else", "restore a valid version"),
    unreadRow("a comment that could hide an entry", readLog(`<!-- -->\n${standing}`), ["unreadable"], "comment", "restore a valid version"),
    unreadRow("an open conflict", readLog(standing, { conflicts: 1 }), ["open-conflict"], "open conflict",
      `arc status --conflicts work-item/work-item/example/${"0".repeat(64)}`),
    unreadRow("no entry for an ending the approval lists", readLog(errandLog([WORD, word])), ["missing-ending"], ENDING,
      "arc errand merge-word withdraw example --json"),
    unreadRow("an unknown entry where no approval stands", readLog(`${errandLog([ENDING, ending])}\n${unknown}`), ["unknown-entry"], LATER, "ARC CLI"),
    unreadRow("two reasons at once", readLog(beside(unknown), { conflicts: 1 }), ["open-conflict", "unknown-entry"], "conflict", "arc status"),
  ])("halts on $name, with its repair and this request again", async ({ log, reasons, says, repair }) => {
    const { host, request, merge } = givenAheadErrand(log), result = await merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry", coordinates: { observedTarget: null, observedBaseOid: null } });
    const conditions = conditionsOf(result);
    expect(conditions.map(({ condition, reason }) => [condition, reason])).toEqual(reasons.map(reason => ["word", reason]));
    expect(conditions[0]).toMatchObject({ detail: expect.stringContaining(says), repair: expect.stringContaining(repair) });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(host).toMatchObject({ ...untouched, verdicts: 0 });
  });

  it("halts on each reason the read gave before the log was looked into", async () => {
    const conditions = [{ condition: "word", reason: "pull-failed", detail: "The remote is unreachable.", repair: "Retry the pull." },
      { condition: "word", reason: "pull-notice", detail: "Its history diverged.", repair: "Repair the ref." }] as const;
    const { host, request, merge } = givenAheadErrand({ status: "unread", conditions }), result = await merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry", conditions });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject(untouched);
  });

  it("halts where the read itself failed, and says what went wrong", async () => {
    const { host, request, merge } = givenAheadErrand(undefined, { overrides: { readWordLog: failing("Git could not read its configuration.") } });
    const result = await merge();
    expect(result).toMatchObject({ state: "conditions-unread", nextAction: "retry", conditions: [{ condition: "word", reason: "log-unread",
      detail: expect.stringContaining("Git could not read its configuration."), repair: expect.any(String) }] });
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(host).toMatchObject(untouched);
  });

  it("has the merge asked for where this clone has a read source, and names it", async () => {
    const { host, merge } = givenAheadErrand({ status: "read-source", remotes: ["upstream"] }), result = await merge();
    expect(result).toMatchObject({ state: "approval-needed", nextAction: "request-approval",
      conditions: [{ condition: "word", reason: "read-source", detail: expect.stringContaining("upstream") }] });
    expect(printed(result).argv).toEqual(ask);
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(host).toMatchObject(untouched);
  });
});

describe("a merge that already landed", () => {
  const landedOnHost = (close: NonNullable<GivenAheadMergeDependencies["closeGeneration"]>) => {
    const errand = givenAheadErrand(undefined, { overrides: { closeGeneration: close } });
    errand.host.merged = true;
    return errand;
  };

  it("is closed with no read of the log, and counts no approval", async () => {
    const { host, reads, merge } = landedOnHost(async () => ({ outcome: "applied" })), result = await merge();
    expect(result).toMatchObject({ state: "merged", nextAction: "complete", providerMergeId: oid("d"), close: { state: "closed", outcome: "applied" } });
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(reads.log).toBe(0);
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it("is reported with the close to finish where the close fails, and no second merge is sent", async () => {
    const { host, reads, merge } = landedOnHost(async () => ({ outcome: "error", detail: "The state remote is unreachable." })), result = await merge();
    expect(result).toMatchObject({ state: "merged", nextAction: "retry", detail: expect.stringContaining("The state remote is unreachable."),
      close: { state: "blocked" }, continuation: { argv: expect.arrayContaining(["arc", "errand", "close", "example"]) } });
    expect(reads.log).toBe(0);
    expect(host.merges).toBe(0);
  });

  it("repeats this request where the checkout now holds a later Errand of the same name", async () => {
    const errand = landedOnHost(async () => ({ outcome: "applied" }));
    errand.dependencies.readCurrentIdentity = async () => ({ ...errand.request.identity, generation: `errand-v1/example/${"f".repeat(32)}` });
    expect(await errand.merge()).toMatchObject({ state: "merged", nextAction: "retry", close: { state: "not-run" },
      continuation: { argv: again, stdin: errand.request } });
  });

  it("gives a failed look for a landing as a failure to run again, without a count", async () => {
    const { host, reads, request, merge } = givenAheadErrand(undefined, { overrides: { readMerged: failing("The host timed out.") } }), result = await merge();
    expect(result).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "provider-operation-failed", detail: "The host timed out." });
    expect(result).not.toHaveProperty("approvalAskedAgain");
    expect(printed(result)).toMatchObject({ argv: again, stdin: request });
    expect(reads.log).toBe(0);
    expect(host).toMatchObject(untouched);
  });
});

describe("today's request", () => {
  it.each([{ name: "with an approval in the log", log: readLog(standing) }, { name: "without one", log: readLog(null) }])("merges as it always did $name, and never looks at the log", async ({ log }) => {
    const { host, reads, completed, dependencies } = givenAheadErrand(log);
    expect(await mergeErrand(completed, dependencies)).toMatchObject({ state: "merged", nextAction: "complete", providerMergeId: oid("d"),
      approvalAskedAgain: { status: "observed", value: 0, changed: [] } });
    expect(reads.log).toBe(0);
    expect(host).toMatchObject({ lifts: 1, merges: 1, merged: true });
  });
});
