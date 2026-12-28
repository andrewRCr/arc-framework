/** exact checkout owner and review artifacts selected for a launch */
import type { Store } from "../../../lib/store/contract.js";
import type { StoreRecord } from "../../../lib/store/read.js";
import { recordReferences, type RecordReference } from "../../../lib/store/identity.js";
import { readReviewWorkUnitByRef, type ReviewWorkUnitLookup } from "../../../lib/store/review-work-unit.js";
import { readReviewRecord } from "../../../lib/store/kinds/review/access-shared.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchArtifacts } from "../../../lib/store/kinds/review/launch/artifacts.js";
import { readReviewCheckoutErrandSelection } from "../hosts/local/review-errand.js";
import type { GitExec } from "../../../lib/git/exec.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ReviewLaunchDesign } from "../core/review-launch-design.js";
import { launchDesignText } from "./review-launch-design.js";

type ReviewLaunchCheckout = ReviewWorkUnitLookup & { exec: GitExec };
type LinkedUnit = NonNullable<Awaited<ReturnType<typeof readReviewWorkUnitByRef>>>;

interface LaunchSource {
  basis: ReviewLaunchBasis;
  observed: StoreRecord[];
  taskList?: StoreRecord;
  design?: ReviewLaunchDesign;
}

async function requiredArtifact(store: Store, reference: RecordReference): Promise<StoreRecord> {
  const record = await readReviewRecord(store, reference);
  if (record !== null) return record;
  const artifact = typeof reference.key === "string" ? reference.key : reference.kind;
  throw new ReviewOwnerSelectionError("invalid-input", `The review design is missing ${artifact}.`,
    { text: "Restore the design unit's artifact, then size the changeset again." });
}

async function readDesignParts(store: Store, unit: LinkedUnit):
Promise<{ versions: ReviewLaunchArtifacts["design"]; records: StoreRecord[] }> {
  const { owner } = unit.record.reference;
  const { design } = unit.meta;
  if (design.length === 1 && design[0] === `spec-${unit.name}.md`) {
    const spec = await requiredArtifact(store, recordReferences["work-item/spec"](owner));
    return { versions: [{ part: "spec", version: spec.version }], records: [spec] };
  }
  if (design.length === 2 && design.includes(`spec-${unit.name}-prd.md`) && design.includes(`spec-${unit.name}-rfc.md`)) {
    const [prd, rfc] = await Promise.all([
      requiredArtifact(store, recordReferences["work-item/companion"](owner, "spec-prd")),
      requiredArtifact(store, recordReferences["work-item/companion"](owner, "spec-rfc")),
    ]);
    return { versions: [{ part: "prd", version: prd.version }, { part: "rfc", version: rfc.version }], records: [prd, rfc] };
  }
  throw new ReviewOwnerSelectionError("invalid-input", "The review design does not resolve to its declared specification.",
    { text: "Restore the design unit's specification and metadata, then size the changeset again." });
}

async function singletonSource(store: Store, branch: string, unit: LinkedUnit): Promise<LaunchSource> {
  const { owner } = unit.record.reference;
  const [design, taskList] = await Promise.all([
    readDesignParts(store, unit),
    requiredArtifact(store, recordReferences["work-item/task-list"](owner)),
  ]);
  return { basis: { kind: "singleton", branch, owner, artifacts: {
    design: design.versions, taskList: taskList.version,
  } }, observed: [unit.record, ...design.records, taskList], taskList, design: launchDesignText(design.versions, design.records) };
}

/** read the checkout branch and exact committed head */
export async function readReviewLaunchHead(input: Pick<ReviewLaunchCheckout, "cwd" | "exec">):
Promise<{ branch: string; headSha: string }> {
  const options = { cwd: input.cwd };
  const [branch, head] = await Promise.all([
    input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], options),
    input.exec("git", ["rev-parse", "--verify", "HEAD^{commit}"], options),
  ]);
  return { branch: branch.stdout.trim(), headSha: head.stdout.trim() };
}

/** read the linked generation independently of its lifecycle placement */
export async function readReviewLaunchSource(input: ReviewLaunchCheckout, branch: string): Promise<LaunchSource> {
  if (!input.store.capabilities.stateOffBranch || branch === "HEAD") {
    throw new ReviewOwnerSelectionError("invalid-input", "This checkout cannot supply an off-branch launch owner.",
      { text: "Use the linked branch of the design unit or Errand with off-branch state." });
  }
  const unit = await readReviewWorkUnitByRef(input, branch);
  if (unit !== null) return singletonSource(input.store, branch, unit);
  const errand = await readReviewCheckoutErrandSelection(input);
  if (errand !== null && errand.record.branch === branch
    && (errand.record.state === "open" || errand.record.state === "awaiting-merge")) {
    return { basis: { kind: "errand", branch, owner: errand.workItem }, observed: [] };
  }
  throw new ReviewOwnerSelectionError("invalid-input", "No review work item owns the checkout branch.",
    { text: "Use the linked checkout of the design unit or Errand, then size the changeset again." });
}

/** attach the owning generation and artifact versions to a committed sizing result */
export async function readReviewLaunchSizingBasis(input: ReviewLaunchCheckout, target: ReviewTarget): Promise<ReviewLaunchBasis> {
  const { branch, headSha } = await readReviewLaunchHead(input);
  if (target.kind !== "change-set" || target.headSha !== headSha) {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing target is not the checkout's committed change-set head.",
      { text: "Run arc review changeset resolve with the current committed change-set coordinates." });
  }
  return (await readReviewLaunchSource(input, branch)).basis;
}
