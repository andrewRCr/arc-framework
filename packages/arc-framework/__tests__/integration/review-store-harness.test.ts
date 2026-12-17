/** Real clones compare independent review readers and retain the status reader's identity ref. */
import { expect, it } from "vitest";
import type { ReviewInvocationInput } from "../../src/scripts/review-gate/runtime/invocation.js";
import { createReviewRepositoryHarness, compareReviewImplementations } from "../helpers/store/review-differential.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { storedLocalProducer } from "../fixtures/stored-local-producer.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { readTransientIdentitySnapshot } from "../../src/lib/errand/identity-snapshot.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { LocalReviewOperationStateStore } from "../../src/scripts/review-gate/hosts/local/operation-state-store.js";
import { readLaneProgress } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { deriveReviewOutcomePassCounts } from "../../src/lib/store/kinds/review/outcome/counts.js";
import { timeLimit } from "../helpers/time-limit.js";

function errandRecord() {
  const value = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand",
    slug: "review-errand", claimId: "1".repeat(32), intent: "Review differential", origin: "description", originEntry: null,
    branch: "chore/review-errand", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z" });
  if (value.kind !== "errand" || value.purpose !== "errand") throw new Error("Expected ordinary Errand");
  return value;
}

it("compares produced pass counts and detects a missing native result", async () => {
  const h = await createReviewRepositoryHarness();
  try {
    const record = errandRecord(), primary = await h.reference.seedErrand(record);
    const projectId = "123e4567-e89b-42d3-a456-426614174099";
    await h.reference.seedProject(projectId);
    const subject = { repositoryId: projectId,
      lineage: { kind: "head-bound" as const, vehicleKind: "errand" as const, vehicleIdentity: record.claimId, headSha: "c".repeat(40) },
      vehicle: { kind: "errand" as const, identity: record.slug, claimId: record.claimId } };
    const repositoryPublisher = new RepositoryGitCommonStatePublisher(h.inRepo.exec, h.inRepo.cwd);
    const repository = storedLocalProducer({ ...subject, publisher: repositoryPublisher,
      operations: new LocalReviewOperationStateStore(repositoryPublisher) });
    const state = await repository.prepare();
    await repository.conclude(state, "clean");
    const observations = {
      inRepo: async (input: ReviewInvocationInput) => {
        const reader = new LocalReviewOperationStateStore(new RepositoryGitCommonStatePublisher(input.exec, input.cwd));
        const progress = await readLaneProgress(reader, { lane: "standard", repositoryId: projectId,
          headSha: state.target.headSha, lineage: state.lineage });
        if (progress.status !== "recorded") throw new Error("Expected produced lane");
        return { completedPasses: progress.completedPasses, completePasses: progress.completePasses,
          inheritedCompletedPasses: 0, inheritedCompletePasses: 0, nextLogicalPass: progress.completedPasses + 1 };
      },
      native: async (input: ReviewInvocationInput) => {
        if (input.store === undefined) throw new Error("Expected native Store");
        const listing = await createReviewOutcomePort(input.store, primary.reference.owner).list();
        if (listing.status !== "complete") throw new Error("Expected complete stored outcomes");
        return deriveReviewOutcomePassCounts({ lane: "standard", lineage: state.lineage,
          outcomes: listing.records.map(({ value }) => value) });
      },
    };
    await expect(compareReviewImplementations(h, observations)).rejects.toThrow(/review observations differ/u);
    const publisher = new RepositoryGitCommonStatePublisher(h.native.exec, h.native.cwd);
    const ports = bindNativeReviewPorts({ store: h.reference.store, owner: primary.reference.owner,
      publisher, projectId: h.reference.projectId });
    const native = storedLocalProducer({ ...subject, publisher, operations: ports.inFlight });
    await native.conclude(await native.prepare(), "clean");
    const compared = await compareReviewImplementations(h, observations);
    expect(compared.native).toEqual(compared.inRepo);
    expect(compared.native).toMatchObject({ completedPasses: 1, completePasses: 1, nextLogicalPass: 2 });
  } finally { await h.cleanup(); }
}, timeLimit("interim30s"));

it("dual-seeds the retained Errand status reader with a real identity-ref commit", async () => {
  const h = await createReviewRepositoryHarness();
  try {
    const record = errandRecord();
    await h.reference.seedErrand(record);
    await h.seedErrandRef(record, "test-user");
    const read = await readTransientIdentitySnapshot({ exec: h.native.exec, identity: "test-user" });
    expect(read.kind).toBe("complete");
    if (read.kind !== "complete") throw new Error("Expected identity-ref snapshot");
    expect(read.records.get(record.slug)).toEqual(record);
  } finally { await h.cleanup(); }
}, timeLimit("interim30s"));
