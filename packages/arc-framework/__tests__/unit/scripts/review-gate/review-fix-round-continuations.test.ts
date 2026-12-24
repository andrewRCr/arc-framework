/** where a recorded fix's read goes, once the caller says whether the local reader can run */
import { describe, expect, it } from "vitest";

import { bindReviewFixRound, ReviewFixRoundSchema } from "../../../../src/scripts/review-gate/core/review-fix-round.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../../src/scripts/review-gate/policy/standard-review.js";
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
  configured = { local: true, hosted: true }, resolved: object = resolvedHosted) {
  const entries: unknown[] = [];
  const result = await continueToNextLook(advanced(state, fixRound), entry => { entries.push(entry); return Promise.resolve(resolved); },
    { ...judgment, configured: () => Promise.resolve(configured) });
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

describe("a fix whose approved local reader is lost before its read", () => {
  it.each([
    ["errand-advanced", { argv: request.argv, stdin: request.stdin }],
    ["singleton-advanced", { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", localCodeReaderUnavailable: true } }],
  ])("returns %s to the Owner, who accepts a stop or takes the complete hosted pass", async (state, hosted) => {
    const { result } = await nextLook(state, round(), { localCodeReaderUnavailable: true });
    expect(result).toMatchObject({ state, continuation: offered, retry: hosted });
    expect(result).toMatchObject({ retry: { text: expect.stringContaining("Where the Owner takes the complete hosted pass instead") } });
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
      stdin: { purpose: "follow-up", localCodeReaderUnavailable: true } } });
  });

  it("names the fix round the acceptance takes, never a launch that says no read is owed", async () => {
    const { result } = await nextLook("singleton-advanced", answered, lost, { local: true, hosted: false }, resolvedStop);
    expect(result).toMatchObject({ continuation: { ...offered, text: expect.stringContaining(answered) }, retry: recheck });
  });
});
