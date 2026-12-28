/** Subject lineage uses the invocation's existing boundary reader. */
import { expect, it } from "vitest";
import { createReferenceFixture } from "../../../../helpers/store/reference-fixture.js";
import { lifecycleSuccess } from "../../../../helpers/store/lifecycle-harness.js";
import { recordReferences, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { scriptGitExec } from "../../../../helpers/git-exec-fake.js";
import { createLocalReviewSubjectResolver } from "../../../../../src/scripts/review-gate/runtime/local-review-subject.js";

it("resolves singleton lineage from the supplied store without Candidate authority", async () => {
  const fixture = createReferenceFixture();
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
  const primary = lifecycleSuccess(await fixture.store.write({ action: "put",
    reference: recordReferences["work-item/meta"](owner), expected: null, content: "{}",
    placement: { kind: "active" }, provenance: { verb: "activate", lifecycleAction: "activate" } }));
  const selected = primary.reference.owner;
  if (selected.type !== "work-item" || selected.uid === undefined) throw new Error("Expected native owner");
  const headSha = "a".repeat(40);
  const boundary = { schemaVersion: 3, mode: "integration-boundary", workUnit: selected.name, ownerUid: selected.uid,
    locus: "review-pending", reservation: null, readinessBinding: null, headSha,
    nextAction: { kind: "continue-review", command: "arc review pre-publication example", interactionText: "Continue review." } };
  lifecycleSuccess(await fixture.store.write({ action: "put",
    reference: recordReferences["review/integration-boundary"](primary.reference.owner),
    expected: null, content: JSON.stringify(boundary), provenance: { verb: "attest", lifecycleAction: "attest" } }));
  const resolver = createLocalReviewSubjectResolver({ cwd: "/unavailable", exec: scriptGitExec([]).exec,
    store: fixture.store, workItem: primary.reference.owner,
    readLive: () => Promise.reject(new Error("unexpected live-context read")),
    candidateReader: { read: () => Promise.reject(new Error("unexpected Candidate read")),
      readSupersessionAncestors: async () => [] } });
  expect(await resolver.resolveLineage({ kind: "work-unit", identity: "example" }, "a".repeat(40)))
    .toEqual({ kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: selected.uid, headSha });
});
