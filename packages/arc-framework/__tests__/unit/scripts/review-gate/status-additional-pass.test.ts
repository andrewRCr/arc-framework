import { expect, it, vi } from "vitest";
import { createReviewDecisionPort } from "../../../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../../src/lib/store/kinds/review/decision/key.js";
import { createReviewOutcomePort } from "../../../../src/lib/store/kinds/review/outcome/access.js";
import { ReviewOutcomeSchema } from "../../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewStatusPort } from "../../../../src/scripts/review-gate/status-composition.js";
import { resolveReviewStatus } from "../../../../src/scripts/review-gate/status.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { seedLocalReviewLaunch } from "../../../helpers/store/review-launch.js";
import { createLocalReviewPreparationFixture } from "../../../fixtures/local-review-preparation.js";
import { localOutcome } from "../../../fixtures/review-outcome.js";

const headSha = "b".repeat(40), ancestor = "a".repeat(40);
const target = { repository: "owner/repo", headRef: "feat/example", headSha };
const pullRequest = 42;
const precedingProducerId = "previous-result";
const authorization = { target: { repository: target.repository, pullRequest, headSha }, lane: "standard" as const,
  precedingProducerId, completedPasses: 1, nextPass: 2 };
const candidate = { number: pullRequest, url: "https://github.com/owner/repo/pull/42", state: "OPEN" as const,
  baseRefName: "main", headRefName: target.headRef, headRefOid: ancestor };
const projectId = "123e4567-e89b-42d3-a456-426614174099";
const doubles = vi.hoisted(() => ({ list: vi.fn(), subject: vi.fn() }));
vi.mock("../../../../src/scripts/review-gate/hosts/github/change-request.js", () => ({
  createGhChangeRequestResolutionPort: () => ({ resolveRepository: async () => target.repository,
    readHeadRef: async () => ({ local: headSha, remote: headSha }), listByHead: doubles.list,
    searchByHeadSha: async () => [], isAncestor: async () => true, confirmLocalCandidate: async () => true }),
}));
vi.mock("../../../../src/scripts/review-gate/core/delivery-member-lookup.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../src/scripts/review-gate/core/delivery-member-lookup.js")>(),
  resolveAcceptableDeliveryBaseRefs: async () => [],
}));
vi.mock("../../../../src/scripts/review-gate/core/review-subject.js", () => ({ resolveReviewSubject: doubles.subject }));
vi.mock("../../../../src/scripts/review-gate/status-local-read.js", () => ({ readAheadReviewStatus: async () => ({
  actualHeadSha: ancestor, localRead: { headSha, required: false }, requiredChecks: "unavailable",
  routedObligation: { state: "settled", detail: "Standing review carries." }, currentBaseOid: ancestor, baseContained: true,
}) }));

it.each([true, false])("reports an unsaved additional pass with an open pull request: %s", async hasPullRequest => {
  const h = createReviewHarness();
  await h.seedProject(projectId);
  const { reference: { owner } } = await h.seedMeta("example", { branch: target.headRef }, { kind: "active" });
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a stored work item");
  doubles.subject.mockResolvedValue({ status: "resolved", workUnitId: owner.name, workItem: owner, member: null });
  doubles.list.mockResolvedValue(hasPullRequest ? [candidate] : []);
  const port = createReviewStatusPort({ cwd: process.cwd(), store: h.store, projectId: async () => projectId,
    exec: async () => ({ stdout: target.headRef }) });
  const retry = () => resolveReviewStatus({ target, additionalPassAuthorization: authorization }, port);
  await expect(resolveReviewStatus({ target }, port)).resolves.toMatchObject({ state: "local-review-current" });
  await expect(retry()).resolves.toMatchObject({ state: "blocked", detail: expect.stringContaining("was not saved"),
    remedy: hasPullRequest ? { argv: expect.arrayContaining(["--additional-pass", JSON.stringify(authorization)]) }
      : { text: expect.stringContaining("publication question") } });

  const saved = await createReviewDecisionPort(h.store, owner).create({ schemaVersion: 1, lane: "standard",
    subject: { lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha },
      headSha, subjectDigest: null },
    choice: { kind: "extra-pass", passCount: authorization.completedPasses,
      precondition: { kind: "additional", precedingProducerId, targetBinding: { kind: "call-target" } } },
    decidedBy: "test-user", decidedAt: "2026-11-01T18:00:00Z", basis: null });
  await expect(retry()).resolves.toMatchObject({ state: "local-review-current" });
  await expect(resolveReviewStatus({ target, additionalPassAuthorization: { ...authorization, decisionKey: reviewDecisionKey(saved.value) } }, port))
    .resolves.toMatchObject({ state: "local-review-current" });

  const reviewed = createLocalReviewPreparationFixture({ repositoryId: projectId }).changeSetTarget;
  const lineage = { kind: "head-bound" as const, vehicleKind: "singleton" as const, vehicleIdentity: owner.uid, headSha: reviewed.headSha };
  const { value: outcome } = await createReviewOutcomePort(h.store, owner).create(ReviewOutcomeSchema.parse(localOutcome({
    target: reviewed, lineage, vehicle: { kind: "work-unit", identity: owner.name },
  })));
  await seedLocalReviewLaunch(h.store, owner, outcome);
  const basis = { kind: "producer" as const, producerId: outcome.attemptId };
  const held = await createReviewDecisionPort(h.store, owner).create({ schemaVersion: 1, lane: "standard",
    subject: { lineage, headSha: reviewed.headSha, subjectDigest: null },
    choice: { kind: "held-additional-pass", owner, repositoryId: projectId, vehicle: "singleton", generation: 1, completedPasses: 1, basis },
    decidedBy: "test-user", decidedAt: "2026-11-01T18:00:00Z", basis: null });
  await expect(resolveReviewStatus({ target, additionalPassAuthorization: { ...authorization, precedingProducerId: undefined,
    basis, decisionKey: reviewDecisionKey(held.value) } }, port)).resolves.toMatchObject({ state: "local-review-current" });
});
