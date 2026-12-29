/** Real CLI assertion for an author's retained pre-publication judgment across a verified response. */
import { expect } from "vitest";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runArc } from "../e2e/helpers.js";
import type { CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { PrePublicationReviewEnvelopeSchema } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import {
  decodePrePublicationReplay, encodePrePublicationReplay, replayTokenFromAction,
} from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { withResultJson } from "./review-result-reading.js";

const changeSet = { changeSetState: "known", contentKind: "code-bearing", reviewRisk: "sensitive",
  changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" };
const lanes = { standard: { scopeMode: "whole-target" } };

/** Capture the repository-backed command while the reviewed Candidate is waiting for its fix. */
export async function captureCandidateFixResume(root: string, original: CandidateManagedRecordV1 | null) {
  if (original === null) throw new Error("expected the reviewed Candidate");
  const changeSetPath = join(root, ".git", "change-set.json");
  const lanesPath = join(root, ".git", "lanes.json");
  await writeFile(changeSetPath, JSON.stringify(changeSet));
  await writeFile(lanesPath, JSON.stringify(lanes));
  const pending = await runArc(["review", "pre-publication", "example", "--self-review", "settled",
    "--change-set", changeSetPath, "--lanes", lanesPath, "--json"], root);
  expect(pending.exitCode, pending.stdout + pending.stderr).toBe(0);
  const envelope = PrePublicationReviewEnvelopeSchema.parse(JSON.parse(pending.stdout));
  if (envelope.locus !== "candidate-fix-pending" || envelope.nextAction.resumeCommand === undefined) {
    throw new Error(`expected a fix resume command: ${pending.stdout}`);
  }
  const command = envelope.nextAction.resumeCommand;
  const judgment = { changeSet, selfReview: "settled", lanes };
  expect(decodePrePublicationReplay(replayTokenFromAction(command, "example"))).toMatchObject({
    ...judgment, candidateId: original.attestation.candidateId, candidateSubjectDigest: original.subject.subjectDigest,
  });

  return async () => {
    const resumed = await runArc(withResultJson(command.split(" ").slice(1)), root);
    expect(resumed.exitCode, resumed.stdout + resumed.stderr).toBe(0);
    const next = PrePublicationReviewEnvelopeSchema.parse(JSON.parse(resumed.stdout));
    expect(next.candidateSubjectDigest).not.toBe(original.subject.subjectDigest);
    const continuation = next.nextAction.kind === "run-convergence-verification"
      ? next.nextAction.postAttestContinuation.nextAction.command : next.nextAction.command;
    expect(decodePrePublicationReplay(replayTokenFromAction(continuation, "example"))).toMatchObject(judgment);
    return resumed;
  };
}

/** resume the retained authority from the subject reviewed before the fix */
export async function resumeVerifiedCandidate(root: string, original: CandidateManagedRecordV1 | null, native: boolean) {
  const argv = ["review", "pre-publication", "example", "--json"];
  if (!native) return runArc(argv, root);
  if (original === null) throw new Error("expected the Candidate before its verified response");

  const previous = { candidateId: original.attestation.candidateId, candidateSubjectDigest: original.subject.subjectDigest };
  const token = encodePrePublicationReplay({ ...previous, changeSet, lanes }, 2);
  const resumed = await runArc([...argv, "--resume", token], root);
  expect(resumed.exitCode, resumed.stderr || resumed.stdout).toBe(0);
  const envelope = PrePublicationReviewEnvelopeSchema.parse(JSON.parse(resumed.stdout));
  if (envelope.locus !== "candidate-review-pending") throw new Error("expected author self-review");
  const next = decodePrePublicationReplay(replayTokenFromAction(envelope.nextAction.command, "example"), 2);
  expect(next).toMatchObject({ candidateId: original.attestation.candidateId, changeSet, lanes,
    candidateSubjectDigest: envelope.candidateSubjectDigest });
  expect(next.candidateSubjectDigest).not.toBe(original.subject.subjectDigest);
  return resumed;
}
