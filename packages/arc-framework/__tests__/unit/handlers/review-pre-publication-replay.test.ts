/** Backend-selected continuations separate call inputs from stored review authority. */
import { expect, it } from "vitest";
import { canonicalDigest } from "../../../src/lib/kernel/index.js";
import { buildPrePublicationResumeCommand, readPrePublicationCall } from "../../../src/handlers/review-pre-publication-replay.js";
import { decodePrePublicationReplay, decodePrePublicationReplayV2, replayTokenFromAction } from "../../../src/scripts/review-gate/policy/pre-publication-replay.js";

const candidateId = canonicalDigest({ candidate: 1 }), candidateSubjectDigest = canonicalDigest({ subject: 1 });
const standard = { scopeMode: "whole-target", invocation: { mode: "force", sourceId: "delegated-agent" } };
const choices = [
  { standard: { ...standard, ceilingOverride: { exhaustedPassCount: 2, nextPass: 3 } } },
  { standard: { ...standard, additionalPassAuthorization: { headSha: "a".repeat(40), precedingProducerId: "producer-1", completedPasses: 2, nextPass: 3 } } },
  { standard: { ...standard, terminus: { mode: "owner-accepted" } } },
];

it.each(choices)("emits only native call inputs while repository replay retains %j", async lanes => {
  const input = { workUnit: "example", candidateId, candidateSubjectDigest,
    judgment: { selfReview: "settled" as const, changeSet: { code: true }, lanes },
    replaySelfReview: "settled" as const, replayLanes: lanes };
  const command = buildPrePublicationResumeCommand({ ...input, schemaVersion: 2 });
  const token = replayTokenFromAction(command, "example");
  const expected = { candidateId, candidateSubjectDigest, selfReview: "settled", changeSet: { code: true }, lanes: { standard } };
  expect(decodePrePublicationReplayV2(token)).toEqual(expected);
  const call = await readPrePublicationCall({ resume: token }, { resolveRoot: () => "/native",
    readText: async () => { throw new Error("A replay has no caller source file"); }, boundarySchemaVersion: () => 2 });
  expect(call).toMatchObject({ status: "ready", schemaVersion: 2, replay: expected,
    judgment: { selfReview: "settled", changeSet: { code: true }, lanes: { standard } } });
  const repositoryToken = replayTokenFromAction(buildPrePublicationResumeCommand({ ...input, schemaVersion: 1 }), "example");
  expect(decodePrePublicationReplay(repositoryToken)).toMatchObject({ lanes });
  const imported = await readPrePublicationCall({ resume: repositoryToken }, { resolveRoot: () => "/native",
    readText: async () => "", boundarySchemaVersion: () => 2 });
  expect(imported).toMatchObject("terminus" in lanes.standard ? { status: "failed", stage: "request" }
    : { status: "ready", replay: { lanes } });
});

it("keeps a native call's grants, never its terminus, when its scope refusal retains them", () => {
  const grants = { ceilingOverride: { exhaustedPassCount: 2, nextPass: 3 }, additionalPassAuthorization: {
    headSha: "a".repeat(40), precedingProducerId: "producer-1", completedPasses: 2, nextPass: 3 } };
  const lanes = { standard: { ...standard, ...grants, terminus: { mode: "owner-accepted" } } };
  const command = buildPrePublicationResumeCommand({ workUnit: "example", candidateId, candidateSubjectDigest,
    judgment: { selfReview: "settled", changeSet: undefined, lanes },
    replaySelfReview: "settled", replayLanes: lanes, schemaVersion: 2, retainGrants: true });
  expect(decodePrePublicationReplayV2(replayTokenFromAction(command, "example"))).toEqual({ candidateId,
    candidateSubjectDigest, selfReview: "settled", lanes: { standard: { ...standard, ...grants } } });
});

it("reports backend-selection failure through the execution error boundary", async () => {
  const error = new Error("Restore the selected review store and retry.");
  expect(await readPrePublicationCall({}, { resolveRoot: () => "/native", readText: async () => "",
    boundarySchemaVersion: () => { throw error; } })).toEqual({ status: "failed", stage: "execution", error });
});

it("refuses a frontline key in fresh lane judgments as an unknown key", async () => {
  const call = await readPrePublicationCall({ lanes: "-" }, { resolveRoot: () => "/repo",
    readText: async () => JSON.stringify({ frontline: { invocation: { mode: "skip" } } }) });
  expect(call).toMatchObject({ status: "failed", stage: "request", error: {
    issues: [expect.objectContaining({ code: "unrecognized_keys", keys: ["frontline"] })],
  } });
});
