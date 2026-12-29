/** Producer-generated independent approvals retained by a real two-clone merge. */
import { refSyncFixture, type RefSyncFixture } from "./ref-sync.js";
import { bindNativeReviewPorts } from "./native-review-ports.js";
import { success } from "./suite-tools.js";
import { makeGitExec } from "../integration.js";
import { localOutcome, frontlineOutcome, hostedOutcome } from "../../fixtures/review-outcome.js";
import { reviewEvidenceFixture } from "../../fixtures/review-evidence.js";
import { createHostedHandleFixture } from "../../fixtures/hosted-review.js";
import { RecordReferenceSchema, type Store } from "../../../src/lib/store/index.js";
import type { OwnerIdentity } from "../../../src/lib/store/identity.js";
import { createProjectIdentityReader } from "../../../src/lib/store/project-identity.js";
import { frontlineCleanOutcome } from "../../fixtures/stored-frontline/outcomes-and-decisions.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { serializeTransientIdentityRecord } from "../../../src/lib/errand/identity-record.js";
import { renderMetaFile } from "../../../src/lib/store/kinds/meta/writers.js";
import { RepositoryGitCommonStatePublisher } from "../../../src/lib/git-common-state.js";
import { ReviewOutcomeSchema } from "../../../src/lib/store/kinds/review/outcome/schema.js";
import { composeReviewDispositionRecord } from "../../../src/lib/store/kinds/review/evidence/composed-record.js";
import { publishNativeReviewApproval } from "../../../src/scripts/review-gate/runtime/native-review-approval.js";

/** Seed one producer before each clone independently approves a different response. */
export async function competingReviewRoots(layout: "default" | "separate", source: "local" | "frontline" | "hosted" = "local",
  vehicle: "unit" | "Errand" = "unit",
  beforeMerge?: (checkout: RefSyncFixture["b"], owner: OwnerIdentity, repositoryId: string) => Promise<void>) {
  const f = await refSyncFixture(layout);
  const historical = ReviewOutcomeSchema.parse(JSON.parse(frontlineCleanOutcome.bytes));
  const projectId = historical.target.repositoryId;
  const provenance = { verb: "seed", lifecycleAction: "create" };
  success(await f.a.store.write({ action: "put", expected: null, provenance,
    reference: RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } }),
    content: JSON.stringify({ projectId }) }));
  const errand = { version: 3, kind: "errand", purpose: "errand", slug: SlugSchema.parse("example"),
    claimId: "1".repeat(32), intent: "Repair one issue", owner: SlugSchema.parse("andrew"), origin: "description", originEntry: null,
    branch: "fix/example", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z" } as const;
  const meta = success(await f.a.store.write({ action: "put", expected: null, placement: { kind: "active" },
    reference: RecordReferenceSchema.parse({ kind: vehicle === "Errand" ? "work-item/record" : "work-item/meta", owner: { type: "work-item", name: "example" } }),
    content: vehicle === "Errand" ? serializeTransientIdentityRecord(errand) : renderMetaFile("example", { state: "Active", owner: "test-user", workClass: "Light", currentWorkflow: "process-task-loop" }),
    provenance: { verb: "start", lifecycleAction: "activate" } }));
  const owner = meta.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact work-item generation");
  const bind = (store: Store, root: string) => ({ ...bindNativeReviewPorts({ store, owner,
    publisher: new RepositoryGitCommonStatePublisher(makeGitExec(root), root), projectId: createProjectIdentityReader(store) }),
    readProjectId: createProjectIdentityReader(store), now: () => "2026-10-30T12:01:00Z" });
  const a = bind(f.a.store, f.a.root), b = bind(f.b.store, f.b.root);
  const target = source === "frontline" ? historical.target
    : createHostedHandleFixture({ repositoryId: projectId }).admission.reviewTarget;
  const findings = [{ findingId: "finding-1", severity: "major" as const,
    locus: "src/example.ts:1", evidenceUrlOrId: "finding-1", sourceOrdinal: 1 }];
  const outcome = ReviewOutcomeSchema.parse(source === "hosted" ? hostedOutcome({ repositoryId: projectId,
    outcome: "findings", findings: [{ findingId: "finding-1",
      severity: "major", sourceOrdinal: 1, origin: "review-thread", commentId: "comment-1", threadId: "thread-1",
      settlement: "reply-and-resolve", locus: "src/example.ts:1", url: "https://example.invalid/thread-1" }] })
    : source === "frontline" ? frontlineOutcome({ target, findings })
      : localOutcome({ target, outcome: "findings", vehicle: { kind: "work-unit", identity: "example" }, findings }));
  await a.outcomes.create(outcome);
  const seedState = (await f.a.git(["rev-parse", `refs/arc/work/${owner.uid}`])).stdout.trim();
  success(await f.a.store.push());
  success(await f.b.store.pull());
  const approve = (ports: typeof a, disposition: "fix" | "defer") => {
    const value = reviewEvidenceFixture(outcome, disposition);
    return outcome.lane === "frontline" ? ports.evidence.create(value)
      : publishNativeReviewApproval({ ...ports, record: composeReviewDispositionRecord(outcome, [value], owner) });
  };
  const fix = await approve(a, "fix");
  const defer = await approve(b, "defer");
  await beforeMerge?.(f.b, owner, projectId);
  success(await f.a.store.push());
  const merged = success(await f.b.store.pull());
  return { ...f, owner, outcome, fix, defer, merged, seedState, nativeA: a, nativeB: b, errand };
}
