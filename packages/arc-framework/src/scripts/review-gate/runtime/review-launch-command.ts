/** confirm a submitted sizing against the committed checkout before recording a launch */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { ReviewLaunchEnvelopeSchema, type ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { validateReviewTarget } from "../core/gate-contract-v2.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";
import { bindReviewLaunchCriteria } from "./review-launch-criteria.js";
import type { z } from "zod";

/** require the exact branch and head captured by the caller's sizing */
async function confirmReviewLaunchSizing(request: ReviewLaunchRequest, input: Pick<ReviewInvocationInput, "cwd" | "exec">) {
  const { launchBasis } = request.sizing.payload;
  if (launchBasis === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing result does not carry a launch basis.",
      { text: "Run arc review changeset resolve with forLaunch set to true and retry with its result." });
  }
  const target = validateReviewTarget(request.sizing.payload.target);
  const { branch, headSha } = await readReviewLaunchHead(input);
  if (target.headSha !== headSha || launchBasis.branch !== branch) {
    const remedy = request.purpose === "criteria-walk"
      ? "Size the current head with arc review changeset resolve and re-mark the criteria before launching."
      : "Size the current head again with arc review changeset resolve before launching.";
    throw new ReviewOwnerSelectionError("invalid-input",
      `The checkout head or branch moved since sizing ${target.headSha} on ${launchBasis.branch}. Observed ${headSha} on ${branch}.`,
      { text: remedy });
  }
  return { target, basis: launchBasis };
}

/** write one immutable launch for the exact source named by the sizing result */
export async function recordReviewLaunch(request: ReviewLaunchRequest, options: ReviewInvocationInput):
Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const { target, basis } = await confirmReviewLaunchSizing(request, input);
  const repositoryId = await input.projectId();
  if (target.repositoryId !== repositoryId || target.kind !== "change-set") {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing result belongs to a different repository or review vehicle.",
      { text: "Size the change set in this checkout with arc review changeset resolve, then retry." });
  }
  const source = await readReviewLaunchSource(input, basis.branch);
  if (!isDeepStrictEqual(basis, source.basis)) {
    throw new ReviewOwnerSelectionError("invalid-input", "The review owner or artifact versions changed since sizing.",
      { text: "Size the current inputs again and renew any affected criteria marks." });
  }
  const { owner } = source.basis;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Launch owner has no work-item generation.");
  const header = { id: randomUUID(), schemaVersion: 1 as const, recordedAt: new Date().toISOString(), repositoryId };
  const launch = source.basis.kind === "singleton" ? {
    ...header,
    binding: { kind: "singleton" as const, singleton: { workUnit: owner.name, uid: owner.uid, headSha: target.headSha } },
    artifacts: source.basis.artifacts,
    criteria: bindReviewLaunchCriteria(source.taskList?.content ?? "", request.marks),
    ...(request.postPublicationFixes === undefined ? {} : { postPublicationFixes: request.postPublicationFixes }),
  } : { ...header, binding: { kind: "errand" as const, headSha: target.headSha } };
  await confirmReviewLaunchSizing(request, input);
  const written = await createReviewLaunch(input.store, owner, launch, source.observed);
  return { schemaVersion: 1, mode: "review-launch", state: "recorded", nextAction: "none", diagnostics: [],
    payload: { reference: written.reference, version: written.version, launch: written.value } };
}
