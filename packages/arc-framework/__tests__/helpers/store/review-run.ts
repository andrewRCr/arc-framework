/** what review has on record for the Errand of `runErrand`: a look that ended, what was approved for its findings, and a stop a person accepted */
import { frontlineCleanOutcome } from "../../fixtures/stored-frontline/outcomes-and-decisions.js";
import { reviewEvidenceFixture } from "../../fixtures/review-evidence.js";
import { localOutcome } from "../../fixtures/review-outcome.js";
import { acceptReviewStop } from "../accept-review-stop.js";
import { CALL_LIMIT } from "../call-limit.js";
import { seedLocalReviewLaunch } from "./review-launch.js";
import type { Client, RunErrand } from "./run-errand.js";
import { put } from "./shared-errand.js";
import { CLAIM } from "../../fixtures/autonomy-boundary.js";
import { createProjectIdentityReader, projectIdentityRecord, resolveProjectIdentity } from "../../../src/lib/store/project-identity.js";
import { createReviewEvidencePort } from "../../../src/lib/store/kinds/review/evidence/access.js";
import { ReviewOutcomeSchema, type ReviewOutcome } from "../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewOutcomePort } from "../../../src/lib/store/kinds/review/outcome/access.js";
import { createReviewTarget } from "../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../src/scripts/review-gate/policy/standard-review.js";

/** the limit of a case at the merge boundary of a run, whose ask reads review, the work in flight and the branch, and windows starts each Git process slowly */
export const MERGE_ASK_MS = 2 * CALL_LIMIT;

const PROJECT = frontlineCleanOutcome.expected.target.repositoryId;

/** give the project its ID, which every record of a review names, where it has none yet. the ID it has is the result */
export async function nameProject({ store }: Client): Promise<string> {
  const named = await resolveProjectIdentity(createProjectIdentityReader(store));
  if (named.status === "ready") return named.id;
  const { reference, content } = projectIdentityRecord(PROJECT);
  await put(store, reference, content);
  return PROJECT;
}

/** record one look at the change as it stands, launched and ended, and read by the project's own agent */
export async function recordLook({ owner }: Pick<RunErrand, "owner">, client: Client, { pass = 1, findings = [] }: { readonly pass?: number; readonly findings?: readonly string[] } = {}): Promise<ReviewOutcome> {
  const { store, exec } = client, repositoryId = await nameProject(client);
  const read = async (...args: string[]): Promise<string> => (await exec("git", args)).stdout.trim(), headSha = await read("rev-parse", "HEAD"), diffBaseSha = await read("merge-base", "HEAD", "origin/main");
  const headTree = await read("rev-parse", "HEAD^{tree}"), diffBaseTree = await read("rev-parse", `${diffBaseSha}^{tree}`);
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId, baseRef: "main", headSha, diffBaseSha, headTree, diffBaseTree });
  // review tells which look came last by when each ended, so no two may end at once
  const outcome = ReviewOutcomeSchema.parse({ ...localOutcome({ target, logicalPass: pass, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, vehicle: { kind: "errand", identity: "tidy-imports", claimId: CLAIM },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: CLAIM, headSha }, outcome: findings.length === 0 ? "clean" : "findings",
    findings: findings.map((locus, index) => ({ findingId: `finding-${index + 1}`, severity: "minor", locus, evidenceUrlOrId: `finding:${index + 1}`, sourceOrdinal: index + 1 })) }), endedAt: `2026-10-19T13:0${pass}:00Z` });
  await createReviewOutcomePort(store, owner).create(outcome);
  await seedLocalReviewLaunch(store, owner, outcome);
  return outcome;
}

/** record that a person had every finding of a look deferred or rejected, which leaves no fix to make */
export async function settleFindings({ owner }: Pick<RunErrand, "owner">, { store }: Client, outcome: ReviewOutcome, disposition: "defer" | "reject"): Promise<void> {
  await createReviewEvidencePort(store, owner).create({ ...reviewEvidenceFixture(outcome, disposition), binding: { kind: "errand", errand: { key: "tidy-imports", claimId: CLAIM, branch: "chore/tidy-imports" } } } as never);
}

/** have a person accept the risk of the review as it stands, in place of a look that is still owed */
export async function acceptRisk(client: Client): Promise<void> {
  await nameProject(client);
  await client.exec("git", ["config", "arc.identity", "andrew"]);
  await acceptReviewStop(client.root);
}
