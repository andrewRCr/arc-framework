/** where a recorded fix's read goes, once the caller says whether the local reader can run */
import { describe, expect, it } from "vitest";

import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import { bindReviewFixRound, ReviewFixRoundSchema } from "../../../../src/scripts/review-gate/core/review-fix-round.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../../src/scripts/review-gate/policy/standard-review.js";
import type { FixHeadMarks } from "../../../../src/scripts/review-gate/runtime/review-launch-marks.js";
import { continueToNextLook } from "../../../../src/scripts/review-gate/review-fix-round-continuations.js";

const reviewedHead = "a".repeat(40);
const fixHeadSha = "d".repeat(40);
const dispositionSetId = `sha256:${"c".repeat(64)}` as const;
const round = (extra: object = {}) => bindReviewFixRound(ReviewFixRoundSchema.parse({ repositoryId: "repository-1",
  owner: { type: "work-item", name: "fixed-unit", uid: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10" },
  code: { source: { kind: "hosted", attemptRef: "attempt-1" }, dispositionSetId }, ...extra }));
const policyRequest = { schemaVersion: 1, lane: "standard", target: { repository: "owner/repo", pullRequest: 42, headSha: reviewedHead },
  standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
  completedPasses: 1, attempts: [] };
const advanced = (state: string, fixRound: string) => ({ state, payload: { policyRequest, fixHeadSha, fixRound } });

const laterRead = { kind: "hosted", sources: ["codex-pr"], scope: "whole-target", coverage: "complete" };
const request = { invariant: "The hosted read is next.", text: "The hosted read is next. Request it.",
  argv: ["arc", "review", "hosted", "request", "-"], stdin: { provider: "codex-pr" } };
/** the lane resolved at the fix head with no local reader, which a complete hosted pass replaces */
const resolvedHosted = { state: "ready", nextAction: "hosted-request", laterRead, continuation: request, closure: { retired: [], blockers: [
  { kind: "code-fix-read-owed", launchId: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10", headSha: fixHeadSha, dispositionSetId,
    findingIds: ["default:F1"], remedy: "Submit a complete pass.", laterRead }] } };
const offered = { argv: ["arc", "review", "stop", "-"], stdin: { action: "offer",
  terms: { fixes: [{ kind: "code", dispositionSetId, findingIds: ["default:F1"] }], withdrawals: [] } } };

/** the lane resolved at the fix head where no reader is left, which names the stop and its own recheck */
const recheck = { invariant: "The stop is accepted.", text: "The stop is accepted. Recheck.", argv: ["arc", "review", "resolve", "-"], stdin: {} };
const resolvedStop = { state: "unavailable", nextAction: "stop", laterRead: { kind: "accepted-stop" }, retry: recheck,
  continuation: { invariant: "No reader is left.", text: "No reader is left. Offer the stop.", ...offered },
  closure: { retired: [], blockers: [{ ...resolvedHosted.closure.blockers[0], laterRead: { kind: "accepted-stop" } }] } };

async function nextLook(state: string, fixRound: string, judgment: { localCodeReaderUnavailable?: true },
  configured = { local: true, hosted: true }, resolved: object = resolvedHosted, marks: FixHeadMarks = "made-again") {
  const entries: unknown[] = [];
  const result = await continueToNextLook(advanced(state, fixRound), entry => { entries.push(entry); return Promise.resolve(resolved); },
    { ...judgment, configured: () => Promise.resolve(configured), marksAt: () => Promise.resolve(marks) });
  return { result, entries };
}

describe("a fix whose read was approved with no local reader", () => {
  const approved = round({ localCodeReaderUnavailable: true });

  it("resolves the lane at the fix head under that judgment, and names the pass the ask showed", async () => {
    const { result, entries } = await nextLook("errand-advanced", approved, {});
    expect(entries).toEqual([expect.objectContaining({ localCodeReaderUnavailable: true,
      target: expect.objectContaining({ headSha: fixHeadSha }) })]);
    expect(result).toMatchObject({ continuation: request });
    expect(result).not.toHaveProperty("retry");
  });

  it("carries it into a design unit's launch at the fix head", async () => {
    const { result } = await nextLook("singleton-advanced", approved, {});
    expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "launch", "-"],
      stdin: { purpose: "follow-up", fixRound: approved, localCodeReaderUnavailable: true } } });
  });

  it("asks the Owner nothing more when the caller says it again", async () => {
    const { result } = await nextLook("errand-advanced", approved, { localCodeReaderUnavailable: true });
    expect(result).toMatchObject({ continuation: request });
  });
});

it("keeps the recheck beside a held pass's request that takes the fix round into its launch", async () => {
  const answered = round({ answers: [{ fixId: "default:F1", shippedOutcomeChanged: false, addsDeferral: false }] });
  const held = { state: "closure-open", nextAction: "finish-review", continuation: request, retry: recheck, closure: { retired: [], blockers: [] } };
  const { result } = await nextLook("errand-advanced", answered, {}, undefined, held);
  expect(result).toMatchObject({ continuation: { argv: request.argv, stdin: { launch: { fixRound: answered } } }, retry: recheck });
});

const criteria = { pass: 1, findingIds: ["report:missing-check"] };

function resolvedJoint(codeRead: object, held = false) {
  const blockers = [{ kind: "criteria-fix-unperformed", launchId: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10",
    headSha: fixHeadSha, ...criteria, remedy: "Record the approved fix." },
    { ...resolvedHosted.closure.blockers[0], laterRead: codeRead },
    ...(held ? [{ kind: "additional-pass-owed", headSha: fixHeadSha, decisionKey: dispositionSetId, laterRead,
      remedy: "Run the additional complete pass." }] : [])];
  return { state: "closure-open", nextAction: "finish-review", continuation: recheck, closure: { retired: [], blockers } };
}

it.each([false, true])("launches the joint fix round before rechecking the lane (hosted pass held: %s)", async held => {
  const fixed = round({ criteria });
  const { result } = await nextLook("singleton-advanced", fixed, {}, undefined,
    resolvedJoint({ kind: "local", source: "delegated-agent" }, held));
  expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "launch", "-"],
    stdin: { purpose: "follow-up", fixRound: fixed, codeSource: "delegated-agent" } }, retry: recheck });
});

it.each([laterRead, { kind: "accepted-stop" }])("returns the joint fix to the Owner when local review becomes unavailable (%o)", async codeRead => {
  const fixRound = round({ criteria });
  const { result } = await nextLook("singleton-advanced", fixRound, { localCodeReaderUnavailable: true }, undefined, resolvedJoint(codeRead));
  expect(result).toMatchObject({ continuation: {
    argv: offered.argv, choiceCondition: "If the Owner accepts a stop.",
    stdin: { action: "offer", terms: { fixes: [...offered.stdin.terms.fixes, { kind: "criteria", ...criteria }] } },
  }, retry: {
    argv: ["arc", "review", "launch", "-"], choiceCondition: "If the Owner takes the complete hosted pass.",
    stdin: { fixRound, localCodeReaderUnavailable: true },
  } });
});

it("carries the approval's unavailable reader into the joint launch", async () => {
  const fixRound = round({ criteria, localCodeReaderUnavailable: true });
  const { result } = await nextLook("singleton-advanced", fixRound, {}, undefined, resolvedJoint(laterRead));
  expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "launch", "-"],
    stdin: { fixRound, localCodeReaderUnavailable: true } }, retry: recheck });
});

describe("a fix whose approved local reader is lost before its read", () => {
  it.each([
    ["errand-advanced", { argv: request.argv, stdin: request.stdin }],
    ["singleton-advanced", { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", localCodeReaderUnavailable: true } }],
  ])("returns %s to the Owner, who accepts a stop or takes the complete hosted pass", async (state, hosted) => {
    const { result } = await nextLook(state, round(), { localCodeReaderUnavailable: true });
    expect(result).toMatchObject({ state, continuation: offered, retry: hosted });
    expect(result).toMatchObject({ retry: { choiceCondition: "If the Owner takes the complete hosted pass." } });
  });

  it("returns nothing to the Owner where the project never had a local reader to lose", async () => {
    const { result } = await nextLook("errand-advanced", round(), { localCodeReaderUnavailable: true }, { local: false, hosted: true });
    expect(result).toMatchObject({ continuation: request });
    expect(result).not.toHaveProperty("retry");
  });

  it("names the fix round an acceptance takes, where the round holds answers no launch has written", async () => {
    const answered = round({ answers: [{ fixId: "default:F1", shippedOutcomeChanged: false, addsDeferral: false }] });
    const { result } = await nextLook("singleton-advanced", answered, { localCodeReaderUnavailable: true });
    expect((result as { continuation: { text: string } }).continuation.text).toContain(answered);
  });
});

describe("a fix whose read has no reader left before a pull request opens", () => {
  const lost = { localCodeReaderUnavailable: true } as const;
  const answered = round({ answers: [{ fixId: "default:F1", shippedOutcomeChanged: false, addsDeferral: false }] });

  it.each([["errand-advanced", true], ["errand-advanced", false], ["singleton-advanced", false]])(
    "names the stop and its recheck for %s, with a hosted source configured: %s", async (state, hosted) => {
      const { result } = await nextLook(state, round(), lost, { local: true, hosted }, resolvedStop);
      expect(result).toMatchObject({ continuation: { ...offered, text: "No reader is left. Offer the stop." }, retry: recheck });
    });

  it("leaves a design unit's Owner the launch that owes the read on the pull request, beside the stop", async () => {
    const { result } = await nextLook("singleton-advanced", round(), lost, { local: true, hosted: true }, resolvedStop);
    expect(result).toMatchObject({ continuation: offered, retry: { argv: ["arc", "review", "launch", "-"],
      stdin: { purpose: "follow-up", localCodeReaderUnavailable: true },
      supply: [{ path: ["sizedAt"] }, { path: ["marks"], detail: expect.stringMatching(/Otherwise an empty list.*refuses the empty list.*every criterion/u) }] } });
  });

  it("prints the stop and the hosted launch as choices with their own input", async () => {
    const { result } = await nextLook("singleton-advanced", round(), lost, { local: true, hosted: true }, resolvedStop);
    const lines = readCommandResult(result).text.split("\n");
    expect(lines).toEqual(expect.arrayContaining([
      "Choice: If the Owner accepts a stop.",
      expect.stringMatching(/^Run: .*\| arc review stop -$/u),
      "Choice: If the Owner takes the complete hosted pass.",
      "Add before running:",
      expect.stringMatching(/^ {2}sizedAt: /u),
      expect.stringMatching(/^ {2}marks: /u),
      expect.stringMatching(/^Run: .*\| arc review launch -$/u),
    ]));
    expect(lines.some(line => line.startsWith("Then run:"))).toBe(false);
    expect(lines.findIndex(line => line.startsWith("  sizedAt:"))).toBeGreaterThan(
      lines.indexOf("Choice: If the Owner takes the complete hosted pass."));
  });

  it("names the fix round the acceptance takes, never a launch that says no read is owed", async () => {
    const { result } = await nextLook("singleton-advanced", answered, lost, { local: true, hosted: false }, resolvedStop);
    expect(result).toMatchObject({ continuation: { ...offered, text: expect.stringContaining(answered) }, retry: recheck });
  });
});

describe("a published fix that no code read follows", () => {
  const answered = { answers: [{ fixId: "default:F1", shippedOutcomeChanged: false, addsDeferral: false }] };
  const criteria = { ...answered, criteria: { pass: 1, findingIds: ["coverage:F1"] } };
  const reviewOff = { state: "no-op", nextAction: "none" };

  it.each([
    ["keeps the marks that stand", answered, "kept", { purpose: "follow-up", marks: [] }, ["sizedAt"]],
    ["witnesses the re-marking an earlier launch awaits", answered, "awaited", { purpose: "marks-only" }, ["sizedAt", "marks"]],
    ["marks again what the fix changed", answered, "made-again", { purpose: "follow-up" }, ["sizedAt", "marks"]],
    // a marks-only launch takes no criteria fix, whose own read this launch opens
    ["launches a criteria fix's bounded read", criteria, "awaited", { purpose: "follow-up", marks: [] }, ["sizedAt"]],
  ] as const)("%s in the launch that records its round", async (_name, extra, marks, stdin, supply) => {
    const fixRound = round(extra);
    const { result } = await nextLook("singleton-advanced", fixRound, {}, undefined, reviewOff, marks);
    const { continuation } = result as { continuation: { argv: string[]; stdin: object; supply: { path: string[] }[] } };
    expect(continuation).toMatchObject({ argv: ["arc", "review", "launch", "-"], reference: { value: fixRound } });
    expect(continuation.stdin).toEqual({ schemaVersion: 1, fixRound, ...stdin });
    expect(continuation.supply.map(({ path }) => path.join("."))).toEqual(supply);
  });
});
