/** each condition on a merge given ahead, answered alone from the results it goes by */
import { describe, expect, it } from "vitest";
import type { InFlightOverlapRead } from "../../../../src/lib/errand/store-overlap.js";
import { parseGivenAheadSettings } from "../../../../src/lib/merge-given-ahead/settings.js";
import { MergeEvidenceSchema } from "../../../../src/lib/store/kinds/autonomy-log/merge-entries.js";
import {
  checkGivenAheadConditions, type GivenAheadConditions, type GivenAheadInput, type GivenAheadPorts,
} from "../../../../src/scripts/integration/given-ahead-conditions.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { digest, oid, target } from "../../../helpers/approved-merge.js";
import { observed, unavailable } from "../../../helpers/host-merge-answers.js";
import { checkReading } from "../../../helpers/integration-checkpoint.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";

const BASE = oid("b");
const config = (list: string, lines = 400) =>
  `merge.given_ahead: true\nmerge.given_ahead_excluded_paths: ${list}\nmerge.given_ahead_max_lines: ${lines}\n`;
const settings = (list = "[.github/*, docs/private.md]", lines?: number) => parseGivenAheadSettings(config(list, lines));
const terms = settings();
if (terms.state !== "on") throw new Error("Expected settings that let a merge be given ahead.");

const codeBar = { completeProducerId: "pass-2", throughProducerId: "fix-read-3", critical: 0, major: 0, localFixReads: true };
const reviewed: ReviewClosure = { blockers: [], retired: [], codeBar };
type Reading = NonNullable<GivenAheadInput["checks"]>;
const green: Extract<Reading, { state: "green" }> = { ...observed, state: "green", nextAction: "complete",
  checks: [{ name: "build", state: "green" }, { name: "lint", state: "green" }] };

const shown = { termsDigest: terms.termsDigest, baseBranch: "main", method: "merge", policyFingerprint: digest("d") } as const;
/** a merge that meets every condition, as the merge command read it */
const met: GivenAheadInput = {
  shown, plan: { target, baseOid: BASE, baseBranch: "main" }, method: { state: "validated", method: "merge", policyFingerprint: digest("d") },
  reviewConfigured: true, closure: reviewed, checks: { ...green, succeeded: ["build"] },
};
const change = { kind: "read", paths: ["src/a.ts", "src/b.ts", "src/c.ts"], size: { kind: "known", metrics: { lines: 212, files: 3 } } } as const;
const fetched = { fetch: { status: "done" } } as const;
/** reads that find nothing against it */
const clear: GivenAheadPorts = {
  readSettings: async () => terms,
  readChange: async () => change,
  readRequiredChecks: async () => ["build", "lint"],
  readHostReview: async () => ({ state: "clear" }),
  readOverlap: async () => ({ state: "clean", items: 6, ...fetched }),
};
const evidence = { settings: BASE, method: digest("d"), paths: 3, size: 212, review: "pass-2", checks: 1, hostReview: 0, overlap: 6 };

const check = (input: Partial<GivenAheadInput> = {}, ports: Partial<GivenAheadPorts> = {}) =>
  checkGivenAheadConditions({ ...met, ...input }, { ...clear, ...ports });

/** expect the named conditions to answer as given, every other one to pass with its evidence, and no evidence of the whole */
async function expectOnly(changed: { [Name in keyof GivenAheadConditions]?: object }, input: Partial<GivenAheadInput>, ports: Partial<GivenAheadPorts> = {}) {
  const result = await check(input, ports);
  const passing = Object.fromEntries(Object.entries(evidence).map(([name, held]) => [name, { state: "passed", evidence: held }]));
  expect(result).toEqual({ conditions: { ...passing, ...changed } });
}

const failed = (reason: string, says: RegExp) => ({ state: "failed", reason, detail: expect.stringMatching(says) as string });
const unread = (reason: string, says: RegExp, repair: RegExp = /\S/u) =>
  ({ state: "unread", reason, detail: expect.stringMatching(says) as string, repair: expect.stringMatching(repair) as string });
const throws = (message: string) => async (): Promise<never> => { throw new Error(message); };

it("gives one piece of evidence for each condition, in the form a record of the merge holds", async () => {
  const result = await check();
  expect(result).toEqual({ evidence, conditions: Object.fromEntries(Object.entries(evidence)
    .map(([name, held]) => [name, { state: "passed", evidence: held }])) });
  assertSchemaAccepts(MergeEvidenceSchema, result.evidence);
});

it("reads everything at the plan's exact base and head, and compares the change's own paths", async () => {
  const asked: Record<string, unknown[]> = {};
  const note = <Args extends unknown[], T>(name: string, read: (...args: Args) => Promise<T>) => (...args: Args) => {
    asked[name] = args;
    return read(...args);
  };
  await check({ plan: { target: { ...target, baseRef: "release" }, baseOid: BASE, baseBranch: "main" } }, {
    readSettings: note("settings", clear.readSettings), readChange: note("change", clear.readChange),
    readRequiredChecks: note("checks", clear.readRequiredChecks), readHostReview: note("review", clear.readHostReview),
    readOverlap: note("overlap", clear.readOverlap) });
  expect(asked).toEqual({ settings: [BASE], change: [BASE, target.headSha], checks: [target.repository, "release"],
    review: [target.repository, target.pullRequest], overlap: ["main", change.paths] });
});

describe("settings", () => {
  it.each([
    { name: "a looser list", now: settings("[docs/private.md]") },
    { name: "a stricter list", now: settings("[.github/*, docs/private.md, lib/*]") },
    { name: "another limit", now: settings(undefined, 300) },
  ])("fails for $name than the one shown", async ({ now }) => {
    await expectOnly({ settings: failed("terms-changed", /excluded paths or the line limit/u) }, {}, { readSettings: async () => now });
  });

  it("fails where the plan fetched another branch than the one shown, even at the same commit", async () => {
    await expectOnly({ settings: failed("base-branch-changed", /main.*release/u) }, { plan: { ...met.plan, baseBranch: "release" } });
  });

  const unjudged = (reason: string, says: RegExp) => ({ paths: unread(reason, says), size: unread(reason, says) });
  it("fails where the step is off, which leaves the paths and the size with nothing to be judged by", async () => {
    const off = parseGivenAheadSettings("merge.given_ahead: false\n");
    await expectOnly({ settings: failed("step-off", /merge\.given_ahead is 'false'/u), ...unjudged("step-off", /merge\.given_ahead is 'false'/u) },
      {}, { readSettings: async () => off });
  });

  it.each([
    { name: "cannot be read", readSettings: async () => ({ state: "unread", reason: "Cannot read the file at the commit." } as const) },
    { name: "cannot be asked for", readSettings: throws("Cannot read the file at the commit.") },
  ])("is unread where the base branch's copy $name, and so are the paths and the size", async ({ readSettings }) => {
    const says = /Cannot read the file at the commit\./u;
    await expectOnly({ settings: unread("settings-unread", says), ...unjudged("settings-unread", says) }, {}, { readSettings });
  });
});

describe("method", () => {
  const blocked = (refusal: Pick<Extract<GivenAheadInput["method"], { state: "blocked" }>, "reason" | "detail">): GivenAheadInput["method"] => ({
    schemaVersion: 1, mode: "review-merge-method-resolve", repository: target.repository, stackPosition: "non-delivery", state: "blocked",
    nextAction: "stop", configuredMethod: "merge", allowedMethods: [], ...refusal,
    remedy: { invariant: "The method must match.", text: "Align it.", argv: ["arc"] } });

  it("fails for another method than the one shown", async () => {
    await expectOnly({ method: failed("method-changed", /merge.*squash/u) },
      { method: { state: "validated", method: "squash", policyFingerprint: digest("d") } });
  });

  it.each([
    { reason: "method-disallowed", says: /main does not allow .*merge/u },
    { reason: "merge-queue", detail: "This branch merges through a queue.", says: /main does not allow .*merge.*through a queue/u },
  ] as const)("fails for one the branch no longer allows ($reason)", async ({ says, ...refusal }) => {
    await expectOnly({ method: failed("method-not-allowed", says) }, { method: blocked(refusal) });
  });

  it("fails for another policy, though it still allows the method", async () => {
    await expectOnly({ method: failed("policy-changed", /still allow.*merge/u) },
      { method: { state: "validated", method: "merge", policyFingerprint: digest("9") } });
  });

  it("is unread where the host's policy cannot be read", async () => {
    await expectOnly({ method: unread("policy-unread", /The host did not answer\./u) },
      { method: blocked({ reason: "policy-unreadable", detail: "The host did not answer." }) });
  });
});

describe("paths and size", () => {
  it("fails on an excluded path alone, and names it", async () => {
    const paths = ["src/a.ts", ".github/workflows/ci.yml", "src/c.ts"];
    await expectOnly({ paths: failed("path-excluded", /\.github\/workflows\/ci\.yml/u) }, {}, { readChange: async () => ({ ...change, paths }) });
  });

  it("fails on the size alone past the limit, and passes at it", async () => {
    const readChange = (lines: number) => async () => ({ ...change, size: { kind: "known", metrics: { lines, files: 3 } } } as const);
    await expectOnly({ size: failed("too-many-lines", /401.*400/u) }, {}, { readChange: readChange(401) });
    expect((await check({}, { readChange: readChange(400) })).evidence).toEqual({ ...evidence, size: 400 });
  });

  it("fails on a size that is not known", async () => {
    await expectOnly({ size: failed("size-unknown", /uncounted-text/u) }, {},
      { readChange: async () => ({ ...change, size: { kind: "unknown", reason: "uncounted-text" } }) });
  });

  it.each([
    { name: "has more than one merge base", readChange: async () => ({ kind: "no-single-merge-base", reason: "ambiguous" } as const),
      reason: "no-single-merge-base", says: /more than one/u },
    { name: "shares no commit with its base", readChange: async () => ({ kind: "no-single-merge-base", reason: "unrelated" } as const),
      reason: "no-single-merge-base", says: /no commit/u },
    { name: "cannot be read", readChange: throws("Git failed."), reason: "range-unreadable", says: /Git failed\./u },
  ])("fails both where the change $name, and compares no other work with it", async ({ readChange, reason, says }) => {
    await expectOnly({ paths: failed(reason, says), size: failed(reason, says), overlap: unread("change-unread", /paths/u) }, {},
      { readChange, readOverlap: throws("Nothing may be compared with a change that was not read.") });
  });
});

describe("review", () => {
  const blocker = { kind: "code-read-owed", headSha: target.headSha, remedy: "Run the owed read." } as const;
  const stop = { kind: "holds", decisionKey: digest("a") } as const;

  it.each([
    { name: "no review source is configured, whatever the closure holds", input: { reviewConfigured: false, closure: { ...reviewed, blockers: [blocker] } },
      reason: "review-off", says: /review\.standard_sources/u },
    { name: "nothing was read of its review", input: { closure: undefined }, reason: "no-closure", says: /no review/iu },
    { name: "no complete pass is credited", input: { closure: { blockers: [], retired: [] } }, reason: "no-complete-pass", says: /complete pass/u },
    { name: "an accepted stop stands in place of a pass", input: { closure: { blockers: [], retired: [], acceptedStop: stop } },
      reason: "accepted-stop", says: /accepted/u },
    { name: "an accepted stop holds beside a credited pass", input: { closure: { ...reviewed, acceptedStop: stop } },
      reason: "accepted-stop", says: /accepted/u },
  ] as const)("fails where $name", async ({ input, reason, says }) => {
    await expectOnly({ review: failed(reason, says) }, input as Partial<GivenAheadInput>);
  });

  it("is unread while the closure holds a blocker, with the blocker's own remedy", async () => {
    await expectOnly({ review: unread("review-open", /code-read-owed/u, /Run the owed read\./u) },
      { closure: { blockers: [blocker], retired: [], acceptedStop: stop } });
  });

  it("passes beside a stop that no longer holds", async () => {
    expect((await check({ closure: { ...reviewed, acceptedStop: { kind: "lost", decisionKey: digest("a") } } })).evidence).toEqual(evidence);
  });
});

describe("checks", () => {
  const skipped = { ...green, succeeded: [] };
  it.each([
    { name: "the branch requires none", ports: { readRequiredChecks: async () => [] }, reason: "none-required", says: /main requires no check/u },
    { name: "a required one failed", checks: checkReading("failed", [{ name: "build", state: "failed" }, { name: "lint", state: "green" }]),
      reason: "check-failed", says: /build/u },
    { name: "all of them were skipped", checks: skipped, reason: "none-succeeded", says: /skipped/u },
    { name: "the reading cannot say that one succeeded", checks: green, reason: "none-succeeded", says: /succeeded/u },
    { name: "one failed and the rules cannot be read", checks: checkReading("failed", [{ name: "build", state: "failed" }]),
      ports: { readRequiredChecks: throws("Rules service unavailable.") }, reason: "check-failed", says: /build/u },
  ] as const)("fails where $name", async ({ reason, says, ...read }) => {
    const { checks = met.checks, ports = {} } = read as { checks?: GivenAheadInput["checks"]; ports?: Partial<GivenAheadPorts> };
    await expectOnly({ checks: failed(reason, says) }, { checks }, ports);
  });

  it.each([
    { name: "one is unfinished", checks: checkReading("pending", [{ name: "build", state: "pending" }]), reason: "checks-pending", says: /build/u },
    { name: "none has reported", checks: { ...observed, state: "unreported", nextAction: "complete", checks: [], detail: "Nothing reported." },
      reason: "checks-unreported", says: /Nothing reported\./u },
    { name: "they cannot be read", checks: unavailable, reason: "checks-unavailable", says: /timed out/u },
    { name: "no reading was kept", checks: undefined, reason: "checks-unavailable", says: /\S/u },
    { name: "the reading found another head", checks: { ...observed, state: "stale-target", nextAction: "stop", actualHeadSha: oid("f") },
      reason: "checks-of-another-target", says: /f{40}/u },
    { name: "the reading found another repository", checks: { ...observed, state: "target-mismatch", nextAction: "stop", actualRepository: "owner/other" },
      reason: "checks-of-another-target", says: /owner\/other/u },
    { name: "the reading is of another head", checks: { ...met.checks, headSha: oid("f") }, reason: "checks-of-another-target", says: /f{40}/u },
    { name: "the reading is of another pull request", checks: { ...met.checks, pullRequest: 43 }, reason: "checks-of-another-target", says: /43/u },
    { name: "the reading says none is required and the rules name one", checks: { ...observed, state: "not-required", nextAction: "complete", checks: [] },
      reason: "checks-disagree", says: /build, lint/u },
  ])("is unread where $name", async ({ checks, reason, says }) => {
    await expectOnly({ checks: unread(reason, says) }, { checks: checks as GivenAheadInput["checks"] });
  });

  it("is unread where the branch's rules cannot be read, though every check succeeded", async () => {
    await expectOnly({ checks: unread("rules-unread", /Rules service unavailable\./u) }, {},
      { readRequiredChecks: throws("Rules service unavailable.") });
  });

  it("takes a reading whose repository is spelled in another case", async () => {
    expect((await check({ checks: { ...green, repository: "Owner/Repo", succeeded: ["build"] } })).evidence).toEqual(evidence);
  });
});

describe("host review", () => {
  it.each([
    { review: { state: "approval-required" }, says: /review is required/u },
    { review: { state: "changes-requested", blockingReviews: [{ reviewId: 7, author: "sam", commitSha: null, submittedAt: "2026-11-01T00:00:00Z" }] }, says: /sam/u },
  ] as const)("fails for $review.state", async ({ review, says }) => {
    await expectOnly({ hostReview: failed(review.state, says) }, {},
      { readHostReview: async () => review as Awaited<ReturnType<GivenAheadPorts["readHostReview"]>> });
  });

  it.each([
    { name: "is unavailable", readHostReview: async () => ({ state: "unavailable", detail: "Review service unavailable." } as const) },
    { name: "cannot be asked for", readHostReview: throws("Review service unavailable.") },
  ])("is unread where the verdict $name", async ({ readHostReview }) => {
    await expectOnly({ hostReview: unread("host-review-unread", /Review service unavailable\./u) }, {}, { readHostReview });
  });
});

describe("overlap", () => {
  const item = { kind: "errand", workItem: "other" } as const;
  const found = { state: "overlap", overlaps: [{ ...item, paths: ["src/a.ts"] }], missing: [] } as const;
  const missing = [{ reason: "location-unknown", detail: "ARC can't tell which checkout holds other." }] as const;
  const offline = { fetch: { status: "failed", detail: "origin did not answer." } } as const;

  it.each([
    { name: "other work changes one of the paths", read: { ...found, ...fetched }, reason: "overlap", says: /other.*src\/a\.ts/u },
    { name: "other work changes one of the paths, though the fetch failed", read: { ...found, ...offline }, reason: "overlap", says: /other.*src\/a\.ts/u },
    { name: "part of the read is missing", read: { state: "incomplete", missing, ...fetched }, reason: "overlap-incomplete", says: /which checkout holds other/u },
    { name: "the read was not made", read: { state: "unavailable", reason: "store-unreadable", detail: "The store can't be read.", ...fetched },
      reason: "overlap-unavailable", says: /The store can't be read\./u },
    { name: "no identity is set, so nothing was fetched", read: { state: "unavailable", reason: "identity-unset", detail: "No ARC identity is set.", fetch: { status: "none" } },
      reason: "overlap-unavailable", says: /No ARC identity is set\./u },
    { name: "nothing was fetched first", read: { state: "clean", items: 6, fetch: { status: "none" } }, reason: "overlap-incomplete", says: /fetch/u },
  ] as { name: string; read: InFlightOverlapRead; reason: string; says: RegExp }[])("fails where $name", async ({ read, reason, says }) => {
    await expectOnly({ overlap: failed(reason, says) }, {}, { readOverlap: async () => read });
  });

  it("fails where the read throws", async () => {
    await expectOnly({ overlap: failed("overlap-unavailable", /The roster can't be read\./u) }, {}, { readOverlap: throws("The roster can't be read.") });
  });

  it.each([
    { name: "clean", read: { state: "clean", items: 6 } },
    { name: "incomplete", read: { state: "incomplete", missing } },
    { name: "unavailable", read: { state: "unavailable", reason: "store-unreadable", detail: "The store can't be read." } },
  ] as const)("is unread where the fetch failed and the rest is $name", async ({ read }) => {
    await expectOnly({ overlap: unread("fetch-failed", /origin did not answer\./u) }, {}, { readOverlap: async () => ({ ...read, ...offline }) as InFlightOverlapRead });
  });
});

it("answers every condition where several fail and others are unread, and gives no evidence", async () => {
  const result = await check({ closure: { blockers: [], retired: [] }, checks: checkReading("pending"),
    method: { state: "validated", method: "squash", policyFingerprint: digest("9") } }, {
    readSettings: async () => parseGivenAheadSettings("merge.given_ahead: false\n"),
    readHostReview: throws("Review service unavailable."), readOverlap: throws("The roster can't be read.") });
  expect(Object.fromEntries(Object.entries(result.conditions).map(([name, { state }]) => [name, state]))).toEqual({ settings: "failed",
    method: "failed", paths: "unread", size: "unread", review: "failed", checks: "unread", hostReview: "unread", overlap: "failed" });
  expect(result).not.toHaveProperty("evidence");
});
