/** recover the earlier design context of completed code reads at the amended head */
import { isDeepStrictEqual } from "node:util";
import { resolveWorkUnitSpecExportPath } from "../../../lib/layout/index.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import type { EarlierCodePass } from "../core/adversarial-record-schema.js";
import type { ReviewCopyInDiff } from "../core/review-primitives.js";
import type { ReviewInvocationInput } from "./invocation.js";
import type { SingletonLaunch } from "./review-launch-amendment.js";

type Checkout = Pick<ReviewInvocationInput, "cwd" | "exec">;

function completedCodeRead(value: ReviewOutcome, launch: SingletonLaunch) {
  return value.lane === "standard" && value.target.repositoryId === launch.repositoryId
    && value.target.headSha === launch.binding.singleton.headSha
    && (value.outcome === "clean" || value.outcome === "findings")
    && value.hosted?.sealedResult?.completion?.kind !== "refused-completion";
}

async function earlierContext(checkout: Checkout, previous: SingletonLaunch, outcome: ReviewOutcome): Promise<EarlierCodePass> {
  const identity = { launchId: previous.id, attemptId: outcome.attemptId };
  if (outcome.hosted === undefined) return { ...identity, kind: "local", design: previous.artifacts.design };
  return { ...identity, kind: "hosted",
    reviewCopyInDiff: await readReviewCopyInDiff(checkout, previous.binding.singleton.workUnit, outcome.target) };
}

/** read whether the admitted PR diff shows a design copy at the head */
export async function readReviewCopyInDiff(checkout: Checkout, workUnit: Parameters<typeof resolveWorkUnitSpecExportPath>[0],
  { diffBaseSha, headSha }: Pick<ReviewOutcome["target"], "diffBaseSha" | "headSha">): Promise<ReviewCopyInDiff> {
  const path = resolveWorkUnitSpecExportPath(workUnit);
  try {
    const { stdout } = await checkout.exec("git",
      ["diff", "--name-only", "--no-renames", "--diff-filter=d", diffBaseSha, headSha, "--", path], { cwd: checkout.cwd });
    return stdout.trim().length > 0 ? "held" : "not-held";
  } catch {
    return "could-not-read";
  }
}

/** return the earlier context of still-standing code results without changing their coverage */
export async function readEarlierCodePasses(checkout: Checkout, store: Store, owner: OwnerIdentity,
  launch: SingletonLaunch, launches: readonly SingletonLaunch[]): Promise<EarlierCodePass[]> {
  const activeRequests = reviewLaunchRequestIds(launches);
  const sources = new Map(launches.flatMap(prior => {
    const request = prior.codeRead?.requestId;
    return request !== undefined && activeRequests.has(request) && !isDeepStrictEqual(prior.artifacts.design, launch.artifacts.design)
      ? [[request, prior] as const] : [];
  }));
  if (sources.size === 0) return [];
  const listing = await createReviewOutcomePort(store, owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  return Promise.all(listing.records.flatMap(({ value }) => {
    const request = reviewOutcomeLaunchRequestId(value);
    const prior = request === null ? undefined : sources.get(request);
    return prior !== undefined && completedCodeRead(value, launch) ? [earlierContext(checkout, prior, value)] : [];
  }));
}
