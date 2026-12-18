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

type StartingPointResult = { kind: "read"; startingPoint: ReviewStartingPoint | null }
  | { kind: "unavailable"; detail: string };

type LocalGit = { cwd: string; exec: GitExec };

/** find the newest launched read with a recoverable starting point */
export async function readLatestReviewStartingPoint(input: LocalGit & {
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
  for (const launch of launches.reverse()) {
    const outcome = launch.codeRead === undefined ? undefined : endings.get(launch.codeRead.requestId);
    const result = await startingPointForLaunch(input, launch, outcome);
    if (result.kind === "unavailable" || result.startingPoint !== null) return result;
  }
  return { kind: "read", startingPoint: null };
}

async function startingPointForLaunch(git: LocalGit, launch: ReviewLaunch, outcome: ReviewOutcome | undefined):
Promise<StartingPointResult> {
  const { codeRead, binding } = launch;
  const headSha = binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha;
  if (outcome === undefined || outcome.lane !== "standard"
    || outcome.lineage.kind === "delivery-member" || outcome.target.headSha !== headSha
    || outcome.target.repositoryId !== launch.repositoryId || outcome.effectiveCoverage !== "complete"
    || (outcome.outcome !== "clean" && outcome.outcome !== "findings")) {
    return { kind: "read", startingPoint: null };
  }
  if (codeRead?.kind === "hosted") {
    const completion = outcome.hosted?.sealedResult?.completion;
    return { kind: "read", startingPoint: completion?.kind === "starting-point" ? completion.startingPoint : null };
  }
  // a bounded correction's stored range does not establish that it received a whole tree difference
  if (codeRead?.kind !== "local" || outcome.local?.receipt === undefined) return { kind: "read", startingPoint: null };
  const result = await deriveLocalReadStartingPoint({ ...git, admittedHeadSha: headSha, observedBaseTipSha: codeRead.baseTipSha,
    read: { kind: "code-complete", input: buildLocalCompleteReviewInput(outcome.target.diffBaseSha, headSha) } });
  if (result.kind === "credited") return { kind: "read", startingPoint: result.startingPoint };
  return result.reason === "admission-unavailable"
    ? { kind: "unavailable", detail: result.detail }
    : { kind: "read", startingPoint: null };
}
