/** Publication refresh follows the Candidate owner's lifecycle and storage backend. */
import { expect, it, vi } from "vitest";
import { canonicalDigest } from "../../../../src/lib/kernel/index.js";
import { projectEffectiveCandidateTarget } from "../../../../src/lib/work-unit/candidate-effective-target.js";
import { projectPublicationBoundary } from "../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { projectReviewStatusPublicationRefusal } from "../../../../src/scripts/review-gate/status-candidate-refusal.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { candidateFixture } from "../../../helpers/store/tracked-write-fixture.js";

async function refreshRefusal(lifecycle: "Integrating" | "Shipped", stateOffBranch: boolean) {
  const record = candidateFixture();
  const candidate = await projectEffectiveCandidateTarget({
    record, current: { revision: record.attestation.baseRevision, subject: record.subject },
    currentBase: record.attestation.baseRevision, projectApplicability: vi.fn(),
  });
  if (candidate.state !== "current") throw new Error("expected a recognized Candidate");
  const boundary = projectPublicationBoundary({ workUnit: "example", branch: "feat/example",
    candidateId: candidate.candidateId, candidateSubjectDigest: canonicalDigest("previous publication"),
    changeRequest: null, reservation: null }, 1);
  const { store } = createReferenceFixture();
  const read = vi.fn(store.read);
  const result = await projectReviewStatusPublicationRefusal(boundary, candidate, {
    lifecycle, store: { ...store, read, capabilities: { ...store.capabilities, stateOffBranch } },
  });
  expect(read).not.toHaveBeenCalled();
  return result;
}

it.each([
  ["Integrating", ["arc", "attest", "example", "--json"]],
  ["Shipped", ["arc", "attest", "example", "--new-root", "--json"]],
] as const)("uses the attestation accepted in the %s lifecycle", async (lifecycle, argv) => {
  expect(await refreshRefusal(lifecycle, false)).toMatchObject({
    state: "blocked", reason: "candidate-publication-refresh-required", remedy: { argv },
  });
});

it.each([
  [false, /then commit the refreshed record and re-run status/u],
  [true, /then re-run status/u],
] as const)("describes publication with off-branch state set to %s", async (stateOffBranch, text) => {
  expect(await refreshRefusal("Integrating", stateOffBranch)).toMatchObject({
    state: "blocked", reason: "candidate-publication-refresh-required", remedy: { text: expect.stringMatching(text) },
  });
});
