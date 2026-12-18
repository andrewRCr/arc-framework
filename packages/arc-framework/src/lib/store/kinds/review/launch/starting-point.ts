/** read the standing starting point in an owner's launch order */
import { deriveLocalReadStartingPoint } from "../../../../git/local-read-starting-point.js";
import { buildLocalCompleteReviewInput } from "../../../../git/review-read-input.js";
import type { GitExec } from "../../../../git/exec.js";
import type { ReviewStartingPoint } from "../../../../git/review-comparison.js";
import type { ReviewOutcomePort } from "../../../../../scripts/review-gate/core/ports.js";
import type { Store } from "../../../contract.js";
import type { OwnerIdentity } from "../../../identity.js";
import { reviewFactListingError } from "../fact-access.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import { listReviewLaunches, reviewLaunchRequestIds } from "./access.js";
import { reviewOutcomeLaunchRequestId } from "./request-id.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import { readConfirmedLocalResults } from "./local-confirmation.js";
import { createReviewDecisionPort } from "../decision/access.js";
import type { ReviewLaunch } from "./schema.js";

type StartingPointResult = { kind: "read"; startingPoint: null }
  | { kind: "read"; startingPoint: ReviewStartingPoint; outcome: ReviewOutcome }
  | { kind: "unavailable"; detail: string };

type LocalGit = { cwd: string; exec: GitExec };

/** find the newest launched read with a recoverable starting point */
export async function readLatestReviewStartingPoint(input: LocalGit & {
  store: Store;
  owner: OwnerIdentity;
  repositoryId: string;
  outcomes: ReviewOutcomePort;
}): Promise<{ kind: "read"; startingPoint: ReviewStartingPoint | null } | { kind: "unavailable"; detail: string }> {
  const result = await readLatestReviewStartingPointEvidence(input);
  return result.kind === "unavailable" ? result : { kind: "read", startingPoint: result.startingPoint };
}

/** find the newest credited pair together with the exact immutable result behind it */
export async function readLatestReviewStartingPointEvidence(input: LocalGit & {
  store: Store;
  owner: OwnerIdentity;
  repositoryId: string;
  outcomes: ReviewOutcomePort;
}): Promise<StartingPointResult> {
  const launches = (await listReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === input.repositoryId);
  const active = reviewLaunchRequestIds(launches);
  if (active.size === 0) return { kind: "read", startingPoint: null };
  const outcomes = await input.outcomes.list();
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const confirmed = await readConfirmedLocalResults(createReviewDecisionPort(input.store, input.owner));
  const endings = new Map(outcomes.records.flatMap(({ value }) => {
    const id = reviewOutcomeLaunchRequestId(value);
    const concluded = value.local === undefined || confirmed.has(reviewOutcomeKey(value));
    return concluded && id !== null && active.has(id) ? [[id, value] as const] : [];
  }));
  let standing: StartingPointResult = { kind: "read", startingPoint: null };
  for (const launch of launches) {
    const outcome = launch.codeRead === undefined ? undefined : endings.get(launch.codeRead.requestId);
    const result = await startingPointForLaunch(input, launch, outcome, standing);
    if (result.kind === "unavailable" || result.startingPoint !== null) standing = result;
  }
  return standing;
}

async function startingPointForLaunch(git: LocalGit, launch: ReviewLaunch, outcome: ReviewOutcome | undefined,
  standing: StartingPointResult):
Promise<StartingPointResult> {
  const { codeRead, binding } = launch;
  const headSha = binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha;
  if (outcome === undefined || outcome.lane !== "standard"
    || outcome.lineage.kind === "delivery-member" || outcome.target.headSha !== headSha
    || outcome.target.repositoryId !== launch.repositoryId
    || (outcome.outcome !== "clean" && outcome.outcome !== "findings")) {
    return { kind: "read", startingPoint: null };
  }
  if (codeRead?.kind === "hosted") {
    const completion = outcome.hosted?.sealedResult?.completion;
    return completion?.kind === "starting-point" && outcome.effectiveCoverage === "complete"
      ? { kind: "read", startingPoint: completion.startingPoint, outcome }
      : { kind: "read", startingPoint: null };
  }
  if (codeRead?.kind !== "local" || outcome.local?.receipt === undefined) return { kind: "read", startingPoint: null };
  if (outcome.effectiveCoverage === "incremental") return creditExactCorrection(outcome, codeRead.baseTipSha, standing);
  if (outcome.effectiveCoverage !== "complete") return { kind: "read", startingPoint: null };
  const result = await deriveLocalReadStartingPoint({ ...git, admittedHeadSha: headSha, observedBaseTipSha: codeRead.baseTipSha,
    read: { kind: "code-complete", input: buildLocalCompleteReviewInput(outcome.target.diffBaseSha, headSha) } });
  if (result.kind === "credited") return { kind: "read", startingPoint: result.startingPoint, outcome };
  return result.reason === "admission-unavailable"
    ? { kind: "unavailable", detail: result.detail }
    : { kind: "read", startingPoint: null };
}

function creditExactCorrection(outcome: ReviewOutcome, baseTipSha: string, standing: StartingPointResult): StartingPointResult {
  const scope = outcome.correctionScope;
  const { diffBaseSha, headSha } = outcome.target;
  // with the same ancestor as the observed tip, the two landing trees are exactly the two range endpoints
  if (standing.kind === "read" && standing.startingPoint !== null && scope !== undefined
    && scope.predecessorProducerId === standing.outcome.attemptId && scope.predecessorHeadSha === standing.startingPoint.headSha
    && scope.headSha === headSha && baseTipSha === diffBaseSha && baseTipSha === standing.startingPoint.diffBaseSha) {
    return { kind: "read", startingPoint: { diffBaseSha, headSha }, outcome };
  }
  return { kind: "read", startingPoint: null };
}
