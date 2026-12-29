/** launch bindings for fixtures that seed the corresponding native admission or outcome */
import { randomUUID } from "node:crypto";
import type { Store } from "../../../src/lib/store/contract.js";
import { recordReferences, RecordVersionSchema, type OwnerIdentity, type RecordReference } from "../../../src/lib/store/identity.js";
import { createReviewLaunch } from "../../../src/lib/store/kinds/review/launch/access.js";
import { recordLocalResultConfirmation } from "../../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../../src/lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunchArtifacts } from "../../../src/lib/store/kinds/review/launch/artifacts.js";
import type { ReviewLaunch, ReviewLaunchCodeRead, ReviewLaunchReadSkip } from "../../../src/lib/store/kinds/review/launch/schema.js";
import { bindReviewLaunchCriteria, identifyCriteria } from "../../../src/scripts/review-gate/runtime/review-launch-criteria.js";
import type { ReviewOutcome } from "../../../src/lib/store/kinds/review/outcome/schema.js";
import type { HostedAdmission } from "../../../src/scripts/review-gate/hosted/request.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { makeGitExec } from "../integration.js";

const fixtureVersion = RecordVersionSchema.parse("fixture-review-artifact");

/** the design, task list and marked criteria the fixture stored for its unit, with stand-ins for what it did not */
async function storedCriteria(store: Store, owner: OwnerIdentity) {
  const readOf = async (reference: RecordReference) => {
    const read = await store.read({ reference });
    return read.status === "ok" ? read.result : undefined;
  };
  const taskList = await readOf(recordReferences["work-item/task-list"](owner)), spec = await readOf(recordReferences["work-item/spec"](owner));
  const artifacts: ReviewLaunchArtifacts = { taskList: taskList?.version ?? fixtureVersion,
    design: [{ part: "spec", version: spec?.version ?? fixtureVersion }] };
  const content = taskList?.content ?? "";
  const criteria = /^## Success Criteria$/mu.test(content) ? bindReviewLaunchCriteria(content, identifyCriteria(content)
    .map(({ locus }) => ({ locus, state: "[x]" as const, evidence: "source:fixture", deviation: null }))) : [];
  return { artifacts, criteria };
}

async function seedReviewLaunch(store: Store, owner: OwnerIdentity, input: {
  repositoryId: string; headSha: string; recordedAt: string; errand: boolean; codeRead?: ReviewLaunchCodeRead;
  skippedReads?: ReviewLaunchReadSkip[]; owedCodeRead?: ReviewLaunch["owedCodeRead"];
}) {
  const { repositoryId, headSha, recordedAt, codeRead, errand, skippedReads, owedCodeRead } = input;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a native owner generation");
  const header = { schemaVersion: 1 as const, id: randomUUID(), repositoryId, recordedAt,
    ...(codeRead === undefined ? {} : { codeRead }), ...(skippedReads === undefined ? {} : { skippedReads }),
    ...(owedCodeRead === undefined ? {} : { owedCodeRead }) };
  return createReviewLaunch(store, owner, errand ? { ...header, binding: { kind: "errand", headSha } } : {
    ...header, binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
    ...await storedCriteria(store, owner),
  }, []);
}

/**
 * record the walk a design unit launches with at its checkout's head, its criteria read left to no reader and, unless
 * the case says otherwise, code review off. it binds the unit's own spec and task list where the fixture stored them.
 */
export async function seedCriteriaWalk(cwd: string, owner: OwnerIdentity, skippedReads: ReviewLaunchReadSkip[]
  = [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "review-off" }]) {
  const exec = makeGitExec(cwd);
  const { store, projectId } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  const { stdout } = await exec("git", ["rev-parse", "HEAD"], { cwd });
  return seedCriteriaWalkAt(store, owner, { repositoryId: await projectId(), headSha: stdout.trim(), skippedReads });
}

/** record that walk at a named head, where the caller holds the store, marking each criterion its stored task list names */
export async function seedCriteriaWalkAt(store: Store, owner: OwnerIdentity,
  { repositoryId, headSha, ...reads }: { repositoryId: string; headSha: string }
    & ({ skippedReads: ReviewLaunchReadSkip[] } | { owedCodeRead: NonNullable<ReviewLaunch["owedCodeRead"]> })) {
  return seedReviewLaunch(store, owner, { repositoryId, headSha, recordedAt: new Date().toISOString(), errand: false, ...reads });
}

/** bind a fixture admission to its observed base and launch request */
export async function seedHostedReviewLaunch(store: Store, owner: OwnerIdentity, admission: HostedAdmission, recordedAt: string) {
  const { repositoryId, logicalPass, reviewTarget: { headSha, baseRef, diffBaseSha } } = admission;
  return seedReviewLaunch(store, owner, { repositoryId, headSha, recordedAt, errand: admission.vehicle?.kind === "errand",
    codeRead: { kind: "hosted", logicalPass, retryGeneration: 0,
      requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId, logicalPass, retryGeneration: 0 }),
      admission: { headSha, admittedBase: baseRef, earlierStartingPoint: null,
        observation: { baseTipSha: diffBaseSha, mergeBaseSha: diffBaseSha, pullRequestBase: baseRef } },
    },
  });
}

/** bind and confirm the exact finished local result exercised by a fixture */
export async function seedLocalReviewLaunch(store: Store, owner: OwnerIdentity, outcome: ReviewOutcome) {
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (outcome.local === undefined || requestId === null) throw new Error("Expected a local result");
  const { target: { repositoryId, headSha, diffBaseSha }, logicalPass, retryGeneration, endedAt } = outcome;
  const seeded = await seedReviewLaunch(store, owner, { repositoryId, headSha, recordedAt: endedAt,
    errand: outcome.local.vehicle.kind === "errand",
    codeRead: { kind: "local", orderedRead: null, logicalPass, retryGeneration, requestId, baseTipSha: diffBaseSha },
  });
  await recordLocalResultConfirmation(store, owner, outcome, endedAt);
  return seeded;
}
