/** Candidate attestation, publication review boundaries, and delivery withdrawal checks. */
import { describeHeadMergeGate, readCheckedOutHeadTree } from "../lib/checks/head-merge-gate.js";


import type { ReviewIntegrationBoundary } from "../lib/store/kinds/review/integration-boundary/schema.js";
import { readActReviewClosure, readSingletonLandingClosure } from "../scripts/review-gate/runtime/review-closure.js";
import { observeReviewBaseTip } from "../scripts/review-gate/hosts/local/repository-target.js";
import { standingAcceptedRisk } from "../scripts/review-gate/review-closure-schema.js";
import { describeAcceptedReviewRisk } from "../lib/store/kinds/review/decision/accepted-stop-schema.js";
import * as p from "../lib/terminal.js";
import { z } from "zod";
import { declareCliOptionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import { formatValue, parseMetaRecord, setMetaBulletFields, setMetaCandidate } from "../lib/active/meta-reader.js";
import { checkCurrentWorkflowConsistency } from "../lib/active/current-workflow-consistency.js";
import { checkAdvancingPause } from "../lib/store/lifecycle-pause.js";
import { assertAttestableBoundary, writeStoredAttestation, type StoredAttestationInput } from "../lib/store/attest-publication.js";
import type { StoreRecord } from "../lib/store/read.js";
import type { RecordObservation } from "../lib/store/write.js";
import { isOffBranchStoreRefusal, StoreRefusalError } from "../lib/store/refusal-error.js";
import type { Store } from "../lib/store/contract.js";
import { retryEndedItemHistory } from "../lib/store/history-retry.js";
import { usesOffBranchState, readWorkUnit } from "../lib/store/lifecycle-write.js";
import { lifecycleRecordPath } from "../lib/store/lifecycle-record-path.js";
import { recordReferences, type OwnerIdentity, type RecordReference } from "../lib/store/identity.js";
import { ParsedMetaRecordSchema } from "../lib/active/meta-schema.js";
import { resolveTaskListPath } from "../commands/active.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { exportWorkUnitSpec } from "../lib/work-unit/design-export.js";
import { createPublicationBoundaryAccess, openPublicationReviewContext } from "./lifecycle-publication-boundary.js";
import { CanonicalDigestSchema } from "../lib/kernel/schema/vocabulary.js";
import { resolveReviewInvocation } from "../scripts/review-gate/runtime/invocation.js";
import { RepositoryDeliveryMemberLookup } from "../scripts/review-gate/hosts/local/delivery-member-lookup.js";
import { createReviewCompositionContext } from "../scripts/review-gate/runtime/composition-context.js";
import { actOnPublicationCriteria } from "./publication-criteria-act.js";
import { defaultReviewHandlerBoundary } from "./review-handler.js";
import {
  resolveRepositoryIdentity,
  withRepositoryReviewOperationLock,
} from "../scripts/review-gate/hosts/local/git-common-state.js";
import {
  laneContinuationOperationId,
  readLaneProgressOwner,
} from "../scripts/review-gate/lane-progress.js";
import { livePredecessorReviewAttempt } from "../scripts/review-gate/lane-progress-supersession.js";
import { createRawGitExec } from "../lib/io-context.js";
import { materializeArcPath } from "../lib/layout/index.js";
import { buildLifecycleIndex } from "../lib/work-unit/lifecycle-index.js";
import { runSingletonStorePublish } from "../lib/work-unit/verbs/publish-store.js";
import { olderSingletonBoundary, readSingletonPublicationOwner, singletonPrePublicationRequired } from "../scripts/review-gate/runtime/singleton-publication.js";
import { boundaryAtPublishedHead, publicationHeadMoved, publishRerun, publishWithDesignCopy, readPublicationCopy, readPublicationHead,
  writeCopyCommitStop } from "../scripts/review-gate/runtime/singleton-publication-copy.js";
import { readSingletonPublicationReadiness } from "../scripts/review-gate/runtime/readiness-binding.js";
import { prepareNativePublicationClaim } from "../lib/store/kinds/review/integration-boundary/publication.js";
import { runPublish, type PublishResult } from "../lib/work-unit/verbs/publish.js";
import { AttestResultSchema, runAttest, type AttestContext } from "../lib/work-unit/verbs/attest.js";
import { CandidateVerificationEvidenceRefSchema } from
  "../lib/work-unit/candidate-attestation.js";
import {
  collectGitCandidateSubject,
  collectUnstagedReviewablePaths,
} from "../lib/work-unit/git-candidate-subject.js";
import {
  readCandidateRecordVersioned,
  writeCandidateRecord,
} from "../lib/store/kinds/review/candidate/access.js";
import { readRepositoryCandidateRecordRevision } from "../lib/store/kinds/review/candidate/history.js";
import { projectGitCandidateEffectiveTarget } from "../lib/work-unit/git-candidate-effective-target.js";
import {
  inspectRepositoryDeliveryCandidateRenewal,
  inspectRepositoryDeliveryReopen,
} from "../lib/delivery/repository-entry.js";
import { readAttestInput } from "../lib/store/attest-input.js";
import { bindDeliveryWorkItem } from "./delivery-review-fix-entry.js";
import {
  readStoredSubmissionBoundaryVersioned,
  readSubmissionBoundaryVersioned,
  writeSubmissionBoundary,
} from "../lib/store/kinds/review/integration-boundary/access.js";
import {
  projectCandidateReviewBoundary,
  projectCandidateReviewResumeBoundary,
  projectCorrectiveDeliveryStatusBoundary,
  recoverAttestedOwnerTerminusBoundary,
  recoverAttestedSingletonPublicationBoundary,
} from "../scripts/review-gate/policy/integration-boundary-locus.js";
import { attestArgv, attestNewRootArgv, spineRemedy } from "../scripts/integration/spine-refusal.js";
import { SlugSchema, validateManagedPath } from "../lib/kernel/index.js";
import { type InteractionContext } from "../lib/command-input/interaction-context.js";
import { ProjectIdentityError } from "../lib/store/project-identity.js";
import { isNativeTypedRefusal, nativeRefusalReport, rethrowNativeRefusal } from "../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { resolveNamedReviewWorkUnitInvocation } from "../scripts/review-gate/runtime/review-work-unit.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import type { PublishOptions } from "./lifecycle.js";
import {
  buildExecutor,
  lifecycleFs,
  parseLifecycleCommand,
  projectActiveMetaPath,
  refuse,
  refuseWithRemedy,
  reportOutcome,
  resolveVerbBase,
  type VerbBase,
} from "./lifecycle-shared.js";

class DeliveryCandidateRenewalRefusal extends Error {}

class CandidateReviewRecoveryRefusal extends Error {}

/** Report a project-identity refusal with its recovery guidance, leaving other failures to the caller. */
export function refuseProjectIdentityFailure(error: unknown, json: boolean, notice = ""): boolean {
  if (!(error instanceof ProjectIdentityError)) return false;
  refuseWithRemedy(error.failure.reason + notice, error.failure.remedy, json);
  return true;
}

function refuseAttestationStateFailure(error: unknown, json: boolean, notice = ""): boolean {
  const report = nativeRefusalReport(error);
  if (report === null) return false;
  refuseWithRemedy(report.condition + notice, report.remedy, json, report.refusal);
  return true;
}

/** Adapt the exact Store batch to attestation's publication callback. */
async function publishStoredAttestation(store: Store | undefined, primary: StoreRecord | undefined,
  taskListObservation: RecordObservation | undefined,
  input: Omit<StoredAttestationInput, "store" | "primary" | "taskListObservation">): Promise<Awaited<ReturnType<AttestContext["publish"]>>> {
  if (store === undefined || primary === undefined || taskListObservation === undefined) {
    throw new Error("Native attestation requires its selected metadata, checked task-list basis, and Store.");
  }
  const written = await writeStoredAttestation({ ...input, store, primary, taskListObservation });
  if (written.status === "refused") throw new StoreRefusalError(written.refusal, store.capabilities.stateOffBranch);
  return written.result;
}

/** Name a bounded sample of paths so a wide refusal stays readable without hiding its scale. */
function summarizePaths(paths: readonly string[], limit = 5): string {
  const shown = paths.slice(0, limit).map((path) => `\`${path}\``).join(", ");
  return paths.length <= limit ? shown : `${shown}, and ${paths.length - limit} more`;
}

const candidateRevisionKinds = { 1: "commit", 2: "store version" } as const;

/** Schema-owned Candidate attestation input. */
export const AttestCommandInputSchema = z.object({
  name: SlugSchema,
  json: z.boolean().optional(),
  newRoot: z.boolean().optional(),
  scope: z.enum(["focused", "full"]).default("full"),
  verificationEvidenceRef: CandidateVerificationEvidenceRefSchema.optional(),
  expectedCandidate: CanonicalDigestSchema.optional(),
  expectedSubject: CanonicalDigestSchema.optional(),
}).strict().superRefine((value, refinement) => {
  if ((value.expectedCandidate === undefined) !== (value.expectedSubject === undefined)) {
    refinement.addIssue({
      code: "custom",
      path: [value.expectedCandidate === undefined ? "expectedCandidate" : "expectedSubject"],
      message: "--expected-candidate and --expected-subject must be supplied together.",
    });
  }
  if ((value.expectedCandidate !== undefined || value.expectedSubject !== undefined) && value.newRoot !== true) {
    refinement.addIssue({
      code: "custom",
      path: ["newRoot"],
      message: "Bound re-root selectors require --new-root.",
    });
  }
});

/** Options for Candidate attestation. */
export interface AttestOptions {
  json?: boolean;
  newRoot?: boolean;
  scope?: "focused" | "full";
  verificationEvidenceRef?: string;
  expectedCandidate?: string;
  expectedSubject?: string;
}

/** Attest the current verified work-unit subject without changing lifecycle State. */
function convergenceResumeAfterAttest(
  existingBoundary: ReviewIntegrationBoundary | null,
  publication: Parameters<AttestContext["publish"]>[0],
  boundaryMatches: boolean,
): ReviewIntegrationBoundary | null {
  if (existingBoundary === null || !boundaryMatches
    || existingBoundary.locus !== "candidate-convergence-verification-pending") return null;
  const subject = {
    workUnit: publication.name,
    candidateId: publication.candidateId,
    candidateSubjectDigest: publication.candidateSubjectDigest,
  };
  if (existingBoundary.schemaVersion === 2) return projectCandidateReviewResumeBoundary({
    ...subject,
    reservation: existingBoundary.reservation,
    terminus: existingBoundary.terminus,
    deliveryReviewTermini: existingBoundary.deliveryReviewTermini,
    postAttestContinuation: existingBoundary.nextAction.postAttestContinuation,
  }, 2);
  return projectCandidateReviewResumeBoundary({
    workUnit: publication.name,
    candidateId: publication.candidateId,
    candidateSubjectDigest: publication.candidateSubjectDigest,
    reservation: existingBoundary.reservation,
    terminus: existingBoundary.terminus,
    deliveryReviewTermini: existingBoundary.deliveryReviewTermini,
    postAttestContinuation: existingBoundary.nextAction.postAttestContinuation,
  });
}

/**
 * Attest the verified Candidate without changing lifecycle state.
 * @param name - Work-unit slug to attest.
 * @param opts - Candidate selectors and output options.
 * @param context - Optional interaction and subprocess context.
 * @returns Resolves after reporting the attestation result.
 */
export async function handleAttest(
  name: string | undefined,
  opts: AttestOptions,
  context?: InteractionContext,
): Promise<void> {
  if (opts.json !== true) p.intro("arc attest");
  const input = parseLifecycleCommand(
    AttestCommandInputSchema,
    {
      name: name?.trim(),
      json: opts.json,
      newRoot: opts.newRoot,
      scope: opts.scope,
      verificationEvidenceRef: opts.verificationEvidenceRef,
      expectedCandidate: opts.expectedCandidate,
      expectedSubject: opts.expectedSubject,
    },
    ["attest"],
    opts.json === true,
  );
  if (input === null) return;
  const base = await resolveVerbBase(context, input.json === true);
  if (base === null) return;
  await attestCandidateWithReviewBoundary(base, input);
}

/** Execute attestation using the command's resolved checkout, identity, and operational Store. */
export async function attestCandidateWithReviewBoundary(base: VerbBase,
  input: z.infer<typeof AttestCommandInputSchema>): Promise<void> {
  const retry = input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name);
  await refusingStoreFailures(input.json === true, () => attestCandidate(base, input), retry);
}

/**
 * Render a native store, project-identity, or owner refusal raised by any of a verb's reads or writes, and leftover
 * frontline work with its shared remedy and the verb's own retry.
 */
async function refusingStoreFailures(json: boolean, run: () => Promise<void>, retry: readonly string[],
  beforeRefusal?: () => Promise<void>): Promise<void> {
  try { await run(); }
  catch (error) {
    await beforeRefusal?.();
    if (error instanceof FrontlineReviewWorkError) {
      await error.completeVehicle();
      refuseWithRemedy(error.message, { invariant: error.message, text: error.remedy.text, argv: [...retry] }, json);
      return;
    }
    if (!isNativeTypedRefusal(error) || !refuseAttestationStateFailure(error, json)) throw error;
  }
}

async function attestCandidate(base: VerbBase, input: z.infer<typeof AttestCommandInputSchema>): Promise<void> {
  const attesting = base.store === undefined ? base : { ...base, store: retryEndedItemHistory(base.store) };
  const { executor, settings } = await buildExecutor(attesting);
  const boundarySchemaVersion = executor.store?.capabilities.stateOffBranch === true ? 2 : 1;
  const reviewInvocation = resolveReviewInvocation({ ...base, exec: base.io.exec, store: executor.store, projectId: executor.projectId });
  await bindDeliveryWorkItem(base.cwd, base.io.exec, reviewInvocation, input.name);
  if (reviewInvocation.workItem !== undefined
    && await readSingletonPublicationOwner({ ...base, ...reviewInvocation, exec: base.io.exec }, input.name, settings["branch.base"]) !== null) {
    throw singletonPrePublicationRequired(input.name,
      `\`arc attest\` does not apply to design unit \`${input.name}\`, which has no private delivery plan.`);
  }
  const subjectInput = await readAttestInput({ cwd: base.cwd, store: executor.store, workItem: reviewInvocation.workItem,
    readFile: path => base.io.readFile(path), activeMetaPath: projectActiveMetaPath,
    readArchivedMeta: async slug => (await buildLifecycleIndex({ cwd: base.cwd, fs: lifecycleFs })).get(slug),
  }, input.name, input.newRoot === true);
  if (subjectInput.status === "rejected") {
    refuseWithRemedy(subjectInput.reason, subjectInput.remedy, input.json === true, subjectInput.refusal);
    return;
  }
  const { metaPath, meta, taskListPath, lastCompleted } = subjectInput;
  let metaContent = subjectInput.metaContent;
  const absoluteMetaPath = materializeArcPath(base.cwd, metaPath);
  const boundarySnapshot = await readSubmissionBoundaryVersioned(base.cwd, input.name, { store: executor.store, owner: reviewInvocation.workItem });
  const inspectRenewal = () => inspectRepositoryDeliveryCandidateRenewal({
    ...reviewInvocation, cwd: base.cwd, taskListPath: validateManagedPath(taskListPath),
    workUnitId: input.name, baseBranch: settings["branch.base"], exec: base.io.exec,
    sourceBoundary: boundarySnapshot.boundary,
  });
  let deliveryRenewal: Awaited<ReturnType<typeof inspectRepositoryDeliveryCandidateRenewal>> = {
    status: "not-applicable",
  };
  if (meta.state === "Integrating" || meta.state === "Shipped") {
    try {
      deliveryRenewal = await inspectRenewal();
    } catch (error) {
      if (isOffBranchStoreRefusal(error)) throw error;
      deliveryRenewal = { status: "refused", reason: "evidence-unavailable" };
    }
    if (deliveryRenewal.status === "refused") {
      refuseWithRemedy(
        `\`arc attest\` cannot establish exact public delivery Candidate renewal evidence for \`${input.name}\` `
          + `(${deliveryRenewal.reason}).`,
        spineRemedy(
          "Corrective attestation must preserve the exact public Candidate, plan, state, member, and review binding.",
          "Restore the exact public delivery continuation before attesting",
          input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name),
        ),
        input.json === true,
      );
      return;
    }
  }

  const unstaged = await collectUnstagedReviewablePaths({
    cwd: base.cwd,
    name: input.name,
    exec: base.io.exec,
  });
  if (unstaged.length > 0) {
    refuseWithRemedy(
      `\`arc attest\` attests the staged subject, and ${unstaged.length} reviewable path(s) hold `
        + `working-tree content the index does not carry: ${summarizePaths(unstaged)}.`,
      spineRemedy(
        "A Candidate attests the staged subject, so every verified reviewable change must be staged first.",
        "Stage the verified content, then re-attest",
        input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name),
      ),
      input.json === true,
    );
    return;
  }

  // Read here rather than inside attestation's own target dependency: every refusal attestation returns names
  // a Candidate and the subject digest it was measured against, and a subject that was never collected has
  // neither. What blocks it is the shape of the branch's history — the same kind of condition as the checks
  // above, and like them it clears by hand and leaves the same command to re-run.
  const subject = await collectGitCandidateSubject({
    cwd: base.cwd,
    name: input.name,
    baseBranch: settings["branch.base"],
    exec: base.io.exec,
  });
  if (subject.status !== "collected") {
    refuseWithRemedy(
      `\`arc attest\` cannot derive \`${input.name}\`'s subject from a single base `
        + `(${subject.reason}): ${subject.detail}`,
      spineRemedy(
        "A Candidate attests what the branch contributes over one base, which a history leaving two equally "
          + "good ancestors does not name.",
        "Merge the configured base into the branch, then re-attest",
        input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name),
      ),
      input.json === true,
    );
    return;
  }

  const designExport: { result: Awaited<ReturnType<typeof exportWorkUnitSpec>> } = { result: null };
  let result: Awaited<ReturnType<typeof runAttest>>;
  try {
    result = await runAttest({
      boundarySchemaVersion,
      actor: base.identity,
      now: () => new Date().toISOString(),
      verificationEvidenceRef: (slug) => `tasks-${slug}.md#verification`,
      readRecord: (slug) => readCandidateRecordVersioned(base.cwd, slug, { store: executor.store, owner: reviewInvocation.workItem }),
      currentTarget: () => Promise.resolve(subject.target),
      effectiveTarget: (slug, record) => projectGitCandidateEffectiveTarget({
        cwd: base.cwd,
        name: slug,
        baseBranch: settings["branch.base"],
        record,
        exec: base.io.exec,
        rawExec: createRawGitExec(base.cwd),
      }),
      inspectReRootReviewAuthority: async (_slug, candidateId) => {
        const { publisher, family } = createReviewCompositionContext({ ...reviewInvocation, cwd: base.cwd, exec: base.io.exec });
        const store = family.ports.inFlight;
        const repositoryId = await resolveRepositoryIdentity(publisher, undefined, reviewInvocation);
        const lane = "standard";
        const owner = await readLaneProgressOwner(store, {
          lane, repositoryId, headSha: subject.target.revision,
          lineage: { kind: "candidate", candidateId },
        });
        if (owner === null) return null;
        const live = livePredecessorReviewAttempt(owner);
        if (live === null) return null;
        let recordRevision: string;
        try {
          recordRevision = await readRepositoryCandidateRecordRevision({
            ...reviewInvocation, cwd: base.cwd, workUnit: input.name, candidateId,
            reviewHeadSha: live.reviewHeadSha, exec: base.io.exec,
          });
        } catch (error) {
          // Pass a native store refusal through with its own remedy.
          rethrowNativeRefusal(error);
          throw new CandidateReviewRecoveryRefusal(
            error instanceof Error ? error.message : String(error),
          );
        }
        return { lane, ...live, recordRevision };
      },
      publish: async (publication) => {
        let deliveryLocus: ReturnType<typeof projectCorrectiveDeliveryStatusBoundary> | null = null;
        if (deliveryRenewal.status === "ready") {
          const fresh = await inspectRenewal();
          if (fresh.status !== "ready") {
            throw new DeliveryCandidateRenewalRefusal(
              fresh.status === "refused" ? fresh.reason : "delivery evidence disappeared",
            );
          }
          if (boundarySnapshot.boundary === null) {
            throw new DeliveryCandidateRenewalRefusal("public delivery boundary disappeared");
          }
          try {
            deliveryLocus = projectCorrectiveDeliveryStatusBoundary({
              workUnit: publication.name,
              candidateId: publication.candidateId,
              candidateSubjectDigest: publication.candidateSubjectDigest,
              supersedesCandidateId: publication.record.attestation.supersedes ?? null,
              sourceBoundary: boundarySnapshot.boundary,
              deliveryContinuation: fresh.deliveryContinuation,
            });
          } catch (error) {
            throw new DeliveryCandidateRenewalRefusal(
              error instanceof Error ? error.message : String(error),
            );
          }
        }
        const priorMeta = parseMetaRecord(metaContent);
        const existingBoundary = boundarySnapshot.boundary;
        const boundaryMatches = existingBoundary !== null
          && existingBoundary.candidateId === publication.candidateId
          && existingBoundary.candidateSubjectDigest === publication.candidateSubjectDigest;
        const convergenceResume = convergenceResumeAfterAttest(existingBoundary, publication, boundaryMatches);
        const attested = {
          stored: existingBoundary,
          workUnit: publication.name,
          candidateId: publication.candidateId,
          candidateSubjectDigest: publication.candidateSubjectDigest,
          repairCurrent: publication.repairCurrent,
        };
        const ownerTerminusContinuation = recoverAttestedOwnerTerminusBoundary(attested);
        const singletonPublication = recoverAttestedSingletonPublicationBoundary({
          ...attested,
          publicLifecycle: priorMeta.state === "Integrating" || priorMeta.state === "Shipped",
        });
        const locus = deliveryLocus ?? ownerTerminusContinuation ?? convergenceResume
          ?? singletonPublication
          ?? (publication.repairCurrent && boundaryMatches
            ? existingBoundary
            : projectCandidateReviewBoundary({
                workUnit: publication.name,
                candidateId: publication.candidateId,
                candidateSubjectDigest: publication.candidateSubjectDigest,
              }, boundarySchemaVersion));
        assertAttestableBoundary(locus);
        designExport.result = await exportWorkUnitSpec({ cwd: base.cwd, workUnit: publication.name, store: executor.store,
          owner: reviewInvocation.workItem, exec: base.io.exec, trackDesignDocs: settings["storage.track_design_docs"],
          stageMatching: true });
        const recordPath = boundarySchemaVersion === 2 ? null : await writeCandidateRecord(
          base.cwd,
          publication.name,
          publication.record,
          publication.expectedRecordVersion,
          { store: executor.store, owner: reviewInvocation.workItem },
        );
        const nextAction = priorMeta.state === "Shipped" ? publication.nextAction
          : locus === singletonPublication ? locus.nextAction.interactionText
          : boundaryMatches ? publication.nextAction : locus.nextAction.interactionText;
        if (recordPath === null) return publishStoredAttestation(executor.store, subjectInput.primary, subjectInput.taskListObservation, {
          cwd: base.cwd,
          publication, boundary: locus, expectedBoundaryVersion: boundarySnapshot.version, boundaryMatches, nextAction });
        const withCandidate = setMetaCandidate(metaContent, publication.candidateId);
        const orientation: Record<string, string> = {};
        if (!publication.repairCurrent || priorMeta.currentWorkflow !== publication.currentWorkflow) {
          orientation["Current Workflow"] = formatValue(publication.currentWorkflow, "identifier");
        }
        if (!publication.repairCurrent || !boundaryMatches || priorMeta.nextAction === null) {
          orientation["Next Action"] = formatValue(nextAction, "narrative");
        }
        if (lastCompleted !== null && (!publication.repairCurrent || priorMeta.lastCompleted === null)) {
          orientation["Last Completed"] = formatValue(lastCompleted, "narrative");
        }
        if (priorMeta.nextTask !== null) {
          orientation["Next Task"] = "[none]";
        }
        metaContent = Object.keys(orientation).length === 0
          ? withCandidate
          : setMetaBulletFields(withCandidate, orientation);
        const workflowDiagnostics = checkCurrentWorkflowConsistency(parseMetaRecord(metaContent));
        if (workflowDiagnostics.length > 0) throw new Error(workflowDiagnostics[0]);
        const boundaryPath = await writeSubmissionBoundary(
          base.cwd,
          locus,
          boundarySnapshot.version,
          { store: executor.store, owner: reviewInvocation.workItem },
        );
        await base.io.writeFile(absoluteMetaPath, metaContent);
        await base.io.exec("git", ["add", "--", recordPath, metaPath, ...(boundaryPath === null ? [] : [boundaryPath])], { cwd: base.cwd });
        return { recordPath, metaPath, locus };
      },
    }, {
      name: input.name,
      lifecycle: subjectInput.lifecycle,
      newRoot: input.newRoot === true,
      scope: input.scope,
      verificationEvidenceRef: input.verificationEvidenceRef,
      ...(input.expectedCandidate === undefined || input.expectedSubject === undefined
        ? {}
        : {
            expectedBlocked: {
              candidateId: input.expectedCandidate,
              subjectDigest: input.expectedSubject,
            },
          }),
    });
  } catch (error) {
    const notice = designExport.result?.overwritten === true
      ? `\nReplaced design review copy: ${designExport.result.path}` : "";
    if (refuseAttestationStateFailure(error, input.json === true, notice)) return;
    if (error instanceof CandidateReviewRecoveryRefusal) {
      refuseWithRemedy(
        `\`arc attest\` cannot bind the live review to its Candidate record: ${error.message}${notice}`,
        spineRemedy(
          "The review-owning Candidate record must be verified at the exact live review head before re-root.",
          "Restore that review head and its managed Candidate record in local Git history, then retry re-root",
          input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name),
        ),
        input.json === true,
      );
      return;
    }
    if (!(error instanceof DeliveryCandidateRenewalRefusal)) throw error;
    refuseWithRemedy(
      `\`arc attest\` refused stale or mismatched public delivery Candidate renewal for \`${input.name}\`: `
        + error.message + notice,
      spineRemedy(
        "Corrective attestation writes only one exact version-bound public member-review continuation.",
        "Restore the exact public Candidate, plan, state, member, and review evidence, then re-attest",
        input.newRoot === true ? attestNewRootArgv(input.name) : attestArgv(input.name),
      ),
      input.json === true,
    );
    return;
  }

  if ((result.status === "attested" || result.status === "unchanged") && designExport.result !== null) {
    result = { ...result, designExport: designExport.result };
  }
  if (result.status === "unchanged") {
    const currentBoundary = await readSubmissionBoundaryVersioned(base.cwd, input.name, { store: executor.store, owner: reviewInvocation.workItem });
    if (currentBoundary.boundary?.candidateId !== result.locus.candidateId
      || currentBoundary.boundary.candidateSubjectDigest !== result.locus.candidateSubjectDigest) {
      const boundaryPath = await writeSubmissionBoundary(
        base.cwd,
        result.locus,
        currentBoundary.version,
        { store: executor.store, owner: reviewInvocation.workItem },
      );
      if (boundaryPath !== null) await base.io.exec("git", ["add", "--", boundaryPath], { cwd: base.cwd });
    }
  }

  if (input.json === true) {
    process.stdout.write(`${JSON.stringify(AttestResultSchema.parse(result))}\n`);
  } else if (result.status === "blocked") {
    p.log.error(`${result.recommendedActionText}\n${JSON.stringify(result.delta)}`);
  } else if (result.status === "refused") {
    if (result.reason === "re-root-live-review") {
      p.log.error([
        result.recommendedActionText,
        `Candidate: ${result.candidateId}`,
        `Live ${result.lane} attempt: ${result.attemptId} (${result.outcome})`,
        `Review head: ${result.reviewHeadSha}`,
        `Predecessor Candidate record ${candidateRevisionKinds[boundarySchemaVersion]}: ${result.recordRevision}`,
        `Next after restoring this owning checkout to the review head: ${result.nextAction.reviewArgv.join(" ")}`,
      ].join("\n"));
    } else if ("expected" in result) {
      p.log.error([
        result.recommendedActionText,
        `Reason: ${result.reason}`,
        `Expected Candidate: ${result.expected.candidateId}`,
        `Observed Candidate: ${result.observed.candidateId ?? "[none]"}`,
        `Expected Subject: ${result.expected.subjectDigest}`,
        `Observed Subject: ${result.observed.subjectDigest}`,
        `Next: ${result.nextAction.attestArgv.join(" ")}`,
      ].join("\n"));
    } else {
      p.log.error([
        result.recommendedActionText,
        `Candidate: ${result.candidateId ?? "[none]"}`,
        `Subject: ${result.subjectDigest}`,
        `Scope: ${result.requestedScope} requested; ${result.requiredScope} required`,
        `Fresh evidence: ${result.verificationEvidenceProvided ? "supplied" : "missing"}`,
        ...(result.nextAction.verificationEvidenceRequired
          ? []
          : [`Operation: ${result.nextAction.operation}`]),
        `Next: ${result.nextAction.attestArgv.join(" ")}`,
      ].join("\n"));
    }
  } else {
    const lines = [
      `Design unit: ${result.locus.workUnit}`,
      `Candidate:   ${result.locus.candidateId}`,
      `Locus:       ${result.locus.locus}`,
    ];
    if (result.designExport?.overwritten === true) lines.push(`Replaced design review copy: ${result.designExport.path}`);
    if ("operation" in result && result.operation === "convergence") {
      lines.push(`Scope:       ${result.scope}`);
      lines.push(`Evidence:    ${result.verificationEvidenceRef}`);
    }
    p.note(lines.join("\n"), result.status === "unchanged" ? "Candidate unchanged" : "Candidate attested");
    p.outro("Done.");
  }
  if (result.status === "blocked" || result.status === "refused") process.exitCode = 1;
}

async function permitUnpausedPublication(store: Store | undefined, target: string, json: boolean, record?: StoreRecord,
  beforeRefusal?: () => Promise<void>): Promise<boolean> {
  if (store === undefined || !usesOffBranchState(store)) return true;
  const pause = await checkAdvancingPause(store, target, record);
  if (pause.status === "clear") return true;
  await beforeRefusal?.();
  const remedy = pause.remedy ?? pause.refusal?.remedy;
  const rejected = { status: "rejected", reason: pause.reason,
    remedy: spineRemedy(pause.reason, remedy?.text ?? "Repair the design unit before publishing",
      remedy?.argv ?? ["arc", "status", target, "--json"]),
    ...(pause.refusal === undefined ? {} : { refusal: pause.refusal }) };
  if (json) { process.stdout.write(`${JSON.stringify(rejected)}\n`); process.exitCode = 1; }
  else refuse(pause.reason, pause.refusal, remedy);
  return false;
}

/**
 * Publish a lifecycle transition with its exact Candidate and review boundary.
 * @param base - Resolved checkout, identity, and I/O.
 * @param target - Work-unit slug selected by the lifecycle handler.
 * @param input - Validated publication options.
 * @param primary - Checkout- or operand-selected metadata for admission checks.
 * @param reference - Verb admission identity, supplied only for an explicit operand.
 * @returns Resolves after reporting the publication result.
 */
export async function publishCandidateWithReviewBoundary(
  base: VerbBase,
  target: string,
  input: PublishOptions,
  primary?: StoreRecord,
  reference?: RecordReference,
): Promise<void> {
  await refusingStoreFailures(input.json === true, () => publishCandidate(base, target, input, primary, reference),
    ["arc", "publish", target], () => base.reads?.close() ?? Promise.resolve());
}

async function isSingletonPublication(input: ConstructorParameters<typeof RepositoryDeliveryMemberLookup>[0], name: string,
  baseBranch: string, boundary: ReviewIntegrationBoundary): Promise<boolean> {
  if (boundary.reservation !== null) return boundary.reservation.target.kind === "pinned-head";
  const delivery = await new RepositoryDeliveryMemberLookup({ ...input, readOnly: true }).resolveReservationRecords(name,
    baseBranch === "" ? { status: "unestablished" } : { status: "established", ref: `refs/heads/${baseBranch}` });
  return delivery.status !== "planned" && delivery.status !== "bound";
}

async function publishCandidate(base: VerbBase, target: string, input: PublishOptions, primary?: StoreRecord,
  reference?: RecordReference): Promise<void> {
  const { action } = input;

  const { executor, settings } = await buildExecutor(base);
  if (!await permitUnpausedPublication(executor.store, target, input.json === true, primary, () => base.reads?.close() ?? Promise.resolve())) return;
  const reviewInvocation = await resolveNamedReviewWorkUnitInvocation({ ...base, exec: base.io.exec,
    store: executor.store, projectId: executor.projectId, ...(primary === undefined ? {} : { workItem: primary.reference.owner }) }, target);
  const nativeSnapshot = usesOffBranchState(executor.store)
    ? await readStoredSubmissionBoundaryVersioned(base.cwd, target, { store: executor.store, owner: reviewInvocation.workItem })
    : undefined;
  if (nativeSnapshot !== undefined && await readSingletonPublicationOwner(reviewInvocation, target, settings["branch.base"]) !== null) {
    if (nativeSnapshot.boundary !== null && nativeSnapshot.boundary.schemaVersion !== 3) throw olderSingletonBoundary(target);
    const acted = input.criteriaResult === undefined || reviewInvocation.workItem === undefined
      ? { status: "acted" as const, snapshot: nativeSnapshot } : await actOnPublicationCriteria({ workUnit: target,
        invocation: { ...reviewInvocation, workItem: reviewInvocation.workItem }, baseBranch: settings["branch.base"],
        source: input.criteriaResult, readText: source => defaultReviewHandlerBoundary().readText(source) });
    if (acted.status === "rejected") { await base.reads?.close(); refuseWithRemedy(acted.reason, acted.remedy, input.json === true); return; }
    return publishSingleton({ base, input, target, executor, reviewInvocation, reference, snapshot: acted.snapshot,
      trackDesignDocs: settings["storage.track_design_docs"], baseRef: settings["branch.base"].trim() });
  }
  const rawGit = base.reads?.rawExec() ?? createRawGitExec(base.cwd);
  const readCandidateAuthorization = async () => {
    const snapshot = await readCandidateRecordVersioned(base.cwd, target, { store: executor.store, owner: reviewInvocation.workItem });
    const record = snapshot.record;
    if (record === null) return null;
    const effective = await projectGitCandidateEffectiveTarget({
      cwd: base.cwd,
      name: target,
      baseBranch: settings["branch.base"],
      record,
      exec: base.io.exec,
      rawExec: rawGit,
    });
    const candidateSubjectDigest = effective.state === "current"
      ? effective.recognizedTarget.subject.subjectDigest
      : effective.state === "changed" || effective.state === "staged-change"
        ? effective.currentTarget.subject.subjectDigest
        : effective.currentTarget.subjectDigest;
    return {
      record,
      candidateId: record.attestation.candidateId,
      approvedHead: effective.state === "current" ? effective.recognizedTarget.revision : null,
      candidateVersion: snapshot.version,
      candidateSubjectDigest,
      candidateCurrent: effective.state === "current"
        && effective.convergenceVerification === "satisfied",
    };
  };
  const candidate = await readCandidateAuthorization();
  if (candidate === null) {
    await base.reads?.close();
    refuseWithRemedy(
      `Cannot publish \`${target}\`: no managed Candidate record exists.`,
      spineRemedy(
        "Submission requires a managed Candidate attestation.",
        "Attest the candidate",
        ["arc", "attest", target],
      ),
      input.json === true,
    );
    return;
  }
  const record = candidate.record;
  let review: Awaited<ReturnType<typeof openPublicationReviewContext>>;
  try { review = await openPublicationReviewContext({ cwd: base.cwd, exec: base.io.exec, invocation: reviewInvocation, candidateId: candidate.candidateId }); }
  catch (error) {
    await base.reads?.close();
    if (!refuseProjectIdentityFailure(error, input.json === true)) throw error;
    return;
  }
  const { repositoryId, currentHead, readStandardLaneOwnerVersion, readReadinessBinding } = review;
  const boundarySnapshot = await readSubmissionBoundaryVersioned(base.cwd, target, { store: executor.store, owner: reviewInvocation.workItem });
  const boundary = boundarySnapshot.boundary;
  if (boundary === null) {
    await base.reads?.close();
    refuseWithRemedy(
      `Cannot publish \`${target}\`: no durable pre-publication boundary exists.`,
      spineRemedy(
        "Submission requires a settled pre-publication boundary.",
        "Resolve the pre-publication lanes",
        ["arc", "review", "pre-publication", target],
      ),
      input.json === true,
    );
    return;
  }
  const boundaryAccess = createPublicationBoundaryAccess({ cwd: base.cwd, exec: base.io.exec, invocation: reviewInvocation,
    snapshot: { ...boundarySnapshot, boundary }, readStandardLaneOwnerVersion, readReadinessBinding,
    candidateVersion: candidate.candidateVersion });
  const singleton = candidate.approvedHead !== null
    && await isSingletonPublication(reviewInvocation, target, settings["branch.base"].trim(), boundary);
  const owner = reviewInvocation.workItem;
  const closure = !singleton || !reviewInvocation.store.capabilities.stateOffBranch || owner === undefined ? undefined
    : await readActReviewClosure({ ...reviewInvocation, owner, repositoryId,
      act: "publish", boundary, readHead: currentHead,
      subject: { lineage: { kind: "candidate", candidateId: candidate.candidateId },
        headSha: null, subjectDigest: candidate.candidateSubjectDigest } });
  const acceptedRisk = standingAcceptedRisk(closure);
  if (input.json !== true && acceptedRisk !== undefined) p.log.info(describeAcceptedReviewRisk(acceptedRisk));
  const firstBlocker = closure?.blockers[0];
  if (firstBlocker !== undefined) {
    await base.reads?.close();
    const reason = "Review closure remains open.";
    const remedy = spineRemedy(reason, firstBlocker.remedy, ["arc", "publish", target]);
    if (input.json === true) {
      process.stdout.write(`${JSON.stringify({ status: "rejected", reason, remedy, closure })}\n`);
      process.exitCode = 1;
    } else refuseWithRemedy(reason, remedy, false);
    return;
  }
  const closureFacts = closure !== undefined && (closure.retired.length > 0 || closure.owedOnPullRequest !== undefined
    || closure.skippedCodeFixReads !== undefined || closure.comparison !== undefined) ? closure : undefined;
  const result = await withRepositoryReviewOperationLock(
    base.io.exec, base.cwd,
    laneContinuationOperationId({
      lane: "standard", repositoryId, headSha: await currentHead(),
      lineage: { kind: "candidate", candidateId: candidate.candidateId },
    }),
    10_000, async () => {
      const outcome = await runPublish(executor, {
        name: target,
        reference,
        ...(action === undefined ? {} : { nextAction: action }),
        candidateId: candidate.candidateId,
        candidateSubjectDigest: candidate.candidateSubjectDigest,
        candidateCurrent: candidate.candidateCurrent,
        candidateVersion: candidate.candidateVersion,
        boundary,
        refreshCandidateAuthorization: async () => {
          const refreshed = await readCandidateAuthorization();
          if (refreshed === null) {
            return {
              candidateId: record.attestation.candidateId,
              candidateSubjectDigest: candidate.candidateSubjectDigest,
              candidateCurrent: false,
            };
          }
          return refreshed;
        },
        readStandardLaneOwnerVersion, readReadinessBinding,
        ...boundaryAccess.ports,
        ...(singleton ? { requireClosedVerificationTask: true as const } : {}),
        ...(candidate.approvedHead !== null && boundary.reservation?.target.kind !== "delivery" ? {
          mergeGate: { approvedHead: candidate.approvedHead, run: async () => (await import("./check/run-cli.js")).runMergeGate(base.cwd),
            readHeadTree: (head, tree) => readCheckedOutHeadTree(base.io.exec, base.cwd, head, tree) },
        } : {}),
        ...(input.allowAdvisories === true ? { allowAdvisories: true } : {}),
      });
      if (outcome.status === "unchanged") await boundaryAccess.persistUnchanged(outcome.boundary, outcome.verificationTask);
      return outcome;
    }, reviewInvocation.reads);
  await base.reads?.close();
  reportPublicationResult(result, { target, input, store: executor.store, closure, closureFacts });
}

type PublicationCompletion = PublishResult<import("../lib/store/kinds/review/integration-boundary/schema.js").StoredReviewIntegrationBoundary>;

function reportPublicationResult(result: PublicationCompletion, context: {
  target: string; input: PublishOptions; store?: Store; closure?: Awaited<ReturnType<typeof readActReviewClosure>>;
  closureFacts?: Awaited<ReturnType<typeof readActReviewClosure>>;
}): void {
  const { target, input, store, closure, closureFacts } = context;
  if (result.status === "rejected") {
    reportPublicationRefusal(result, { input, store, closure });
    return;
  }
  if (result.status === "unchanged") {
    if (input.json === true) {
      process.stdout.write(`${JSON.stringify({ ...result, closure: closureFacts })}\n`);
    } else {
      p.note(
        `Design unit: ${target}\nLocus:       ${result.boundary.locus}\nNext:        ${result.boundary.nextAction.command}`,
        "Submission unchanged",
      );
    }
    return;
  }
  if (result.status === "reconcile-failed" || result.status === "reconcile-pending") {
    reportPublicationReconcile(result, input);
    return;
  }
  if (result.mergeGate !== undefined && input.json !== true) p.log.info(describeHeadMergeGate(result.mergeGate));
  if (result.reconcile.status === "pending" && input.json !== true) {
    for (const advisory of result.reconcile.prepared.plan.advisories) {
      p.log.info(
        `Accepted reconcile advisory: ${advisory.path}:${advisory.line} — `
        + `${advisory.referenceKind} reference to \`${advisory.subject}\`; `
        + `${advisory.suggestedDisposition}. Context: ${advisory.context}`,
      );
    }
  }
  if (input.json === true) {
    process.stdout.write(`${JSON.stringify({ ...result, closure: closureFacts })}\n`);
    return;
  }
  reportOutcome("Integrating", [`Design unit: ${target}`, `Meta:        ${result.metaPath}`], result.outcome);
}

function reportPublicationRefusal(result: Extract<PublicationCompletion, { status: "rejected" }>, context: {
  input: PublishOptions; store?: Store; closure?: Awaited<ReturnType<typeof readActReviewClosure>>;
}): void {
  const { input, store, closure } = context;
  const acceptedRisk = standingAcceptedRisk(closure);
  if (!usesOffBranchState(store)) refuseWithRemedy(result.reason, result.remedy, input.json === true);
  else if (input.json === true) {
    process.stdout.write(`${JSON.stringify({ ...result, ...(acceptedRisk === undefined ? {} : { closure }) })}\n`);
    process.exitCode = 1;
  }
  else refuse(result.reason, result.refusal, result.remedy);
}

function reportPublicationReconcile(result: Extract<PublicationCompletion, { status: "reconcile-failed" | "reconcile-pending" }>,
  input: PublishOptions): void {
  if (result.status === "reconcile-failed") {
    refuseWithRemedy(result.reason, result.remedy, input.json === true);
    return;
  }
  if (input.json === true) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = 1;
  } else {
    for (const advisory of result.reconcile.prepared.plan.advisories) {
      p.log.info(
        `Reconcile advisory: ${advisory.path}:${advisory.line} — `
        + `${advisory.referenceKind} reference to \`${advisory.subject}\`; `
        + `${advisory.suggestedDisposition}. Context: ${advisory.context}`,
      );
    }
    refuseWithRemedy(result.reason, result.remedy);
  }
}

async function publishSingleton(args: {
  base: VerbBase; input: PublishOptions; target: string; reference?: RecordReference;
  executor: Awaited<ReturnType<typeof buildExecutor>>["executor"];
  reviewInvocation: Awaited<ReturnType<typeof resolveNamedReviewWorkUnitInvocation>>;
  snapshot: Awaited<ReturnType<typeof readStoredSubmissionBoundaryVersioned>>; trackDesignDocs: string; baseRef: string;
}): Promise<void> {
  const { base, input, target, executor, reviewInvocation, reference, snapshot } = args;
  const { store, workItem: owner } = reviewInvocation;
  const { boundary, version } = snapshot;
  if (boundary?.schemaVersion !== 3 || boundary.locus === "review-pending" || owner === undefined) {
    await base.reads?.close();
    const reason = "The design unit has no settled publication boundary.";
    refuseWithRemedy(reason, spineRemedy(reason, "Resolve pre-publication review and retry",
      ["arc", "review", "pre-publication", target]), input.json === true);
    return;
  }
  const context = createReviewCompositionContext(reviewInvocation);
  const repositoryId = await reviewInvocation.projectId();
  const readHead = async () => (await base.io.exec("git", ["rev-parse", "HEAD"], { cwd: base.cwd })).stdout.trim();
  const checkout = { cwd: base.cwd, exec: base.io.exec, workUnit: target };
  const copy = boundary.locus === "publication-ready"
    ? await readPublicationCopy({ ...reviewInvocation, ...checkout, owner, trackDesignDocs: args.trackDesignDocs }) : null;
  const head = await readPublicationHead(checkout, boundary.headSha, copy);
  let published = head === null || boundary.locus !== "publication-ready" ? boundary : boundaryAtPublishedHead(boundary, head);
  const readObservedBaseTip = observeReviewBaseTip({ ...reviewInvocation, baseRef: args.baseRef });
  const readClosure = (readOnly = false) => readSingletonLandingClosure({ ...reviewInvocation, owner, repositoryId, workUnit: target,
    act: "publish", readHead, readOnly, readObservedBaseTip, hostedReservationHead: published.reservation?.target.kind === "pinned-head"
      ? published.reservation.target.headSha : undefined });
  let closure = await readClosure();
  const blocker = closure.blockers[0];
  if (blocker !== undefined) {
    await base.reads?.close();
    const reason = "Review closure remains open.";
    const remedy = spineRemedy(reason, blocker.remedy, ["arc", "publish", target]);
    if (input.json === true) {
      process.stdout.write(`${JSON.stringify({ status: "rejected", reason, remedy, closure })}\n`);
      process.exitCode = 1;
    } else refuseWithRemedy(reason, remedy, false);
    return;
  }
  if (head === null) {
    await base.reads?.close();
    const moved = publicationHeadMoved(target);
    refuseWithRemedy(moved.reason, moved.remedy, input.json === true);
    return;
  }
  const lock = context.family.ports.inFlight.withReviewAdmissionLock;
  if (lock === undefined) throw new Error("The singleton admission lock is unavailable.");
  const result = await lock(() => publishWithDesignCopy({ ...checkout, rerun: publishRerun(input) }, boundary, copy, (next, reviewedHead) => {
    published = next;
    return runSingletonStorePublish({ ...executor, store }, {
      name: target, reference, boundary: next, readHead, nextAction: input.action, allowAdvisories: input.allowAdvisories,
      readClosureBlocker: async () => {
        closure = await readClosure(true);
        return closure.blockers[0]?.remedy;
      },
      mergeGate: { approvedHead: next.headSha, run: async () => (await import("./check/run-cli.js")).runMergeGate(base.cwd),
        readHeadTree: (approved, tree) => readCheckedOutHeadTree(base.io.exec, base.cwd, approved, tree) },
      prepareClaim: claim => prepareNativePublicationClaim({ cwd: base.cwd, store, owner, boundary: claim, expectedVersion: version,
        reviewedHead, readReadinessBinding: () => readSingletonPublicationReadiness({ store, workItem: owner, repositoryId,
          inFlight: context.family.ports.inFlight }) }),
    });
  }));
  await base.reads?.close();
  if (result.status === "commit-required") { writeCopyCommitStop(result, input.json === true); return; }
  const risk = standingAcceptedRisk(closure);
  if (input.json !== true && risk !== undefined) p.log.info(describeAcceptedReviewRisk(risk));
  reportPublicationResult(result, { target, input, store, closure, closureFacts: closure });
}

/** Refuse ordinary reopen as missing delivery evidence. */
function refuseUnavailableDeliveryEvidence(target: string): false {
  refuse(`Ordinary reopen cannot establish exact delivery composition for \`${target}\`: `
    + "the plan, state, or transition evidence is unavailable.");
  return false;
}

/**
 * Check exact delivery composition before a lifecycle withdrawal.
 * @param base - Resolved checkout, identity, and I/O.
 * @param target - Work-unit slug selected by the lifecycle handler.
 * @param settings - Configuration read for lifecycle execution.
 * @returns Whether the delivery composition permits ordinary reopen.
 */
export async function permitDeliveryReopen(
  base: VerbBase,
  target: string,
  settings: Awaited<ReturnType<typeof readConfigSettings>>["settings"],
  record?: StoreRecord,
): Promise<boolean> {
  let taskListPath: string | null;
  let workItem = base.workItem;
  try {
    if (base.store !== undefined && usesOffBranchState(base.store)) {
      const read = await readStoreReopenTaskPath(base.cwd, base.store, target, record);
      if (read === undefined) return false;
      workItem = read.owner;
      taskListPath = read.taskListPath;
    } else {
      const metaPath = projectActiveMetaPath(target);
      const meta = parseMetaRecord(await base.io.readFile(materializeArcPath(base.cwd, metaPath)));
      taskListPath = resolveTaskListPath(metaPath, meta.taskList);
    }
  } catch (error) {
    if (isOffBranchStoreRefusal(error)) { refuse(error.refusal.condition, error.refusal); return false; }
    refuse(`Ordinary reopen cannot establish exact delivery composition for \`${target}\`: `
      + "the active metadata is unavailable.");
    return false;
  }
  if (taskListPath === null) {
    refuse(`Ordinary reopen cannot establish exact delivery composition for \`${target}\`: `
      + "the canonical task-list binding is unavailable.");
    return false;
  }
  let delivery;
  try {
    delivery = await inspectRepositoryDeliveryReopen({
      ...resolveReviewInvocation({ ...base, workItem, exec: base.io.exec }),
      cwd: base.cwd,
      taskListPath,
      workUnitId: target,
      baseBranch: settings["branch.base"],
      exec: base.io.exec,
    });
  } catch (error) {
    if (isOffBranchStoreRefusal(error)) { refuse(error.refusal.condition, error.refusal); return false; }
    return refuseUnavailableDeliveryEvidence(target);
  }
  if (delivery.status !== "reopen-permitted") {
    refuse(delivery.recommendedActionText);
    return false;
  }

  return true;
}

async function readStoreReopenTaskPath(checkoutRoot: string, store: Store, target: string, record?: StoreRecord): Promise<{
  owner: OwnerIdentity; taskListPath: string | null } | undefined> {
  const primary = record === undefined ? await readWorkUnit(store, target) : { status: "ok" as const, result: record };
  if (primary.status === "refused") { refuse(primary.refusal.condition, primary.refusal); return undefined; }
  const meta = ParsedMetaRecordSchema.parse(primary.result.fields);
  const owner = primary.result.reference.owner;
  const task = await store.read({ reference: recordReferences["work-item/task-list"](owner) });
  if (task.status === "refused") { refuse(task.refusal.condition, task.refusal); return undefined; }
  const projected = await lifecycleRecordPath(checkoutRoot, primary.result, task.result);
  return { owner, taskListPath: projected !== null && meta.taskList === projected.split("/").at(-1) ? projected : null };
}

/** Command-owned Candidate attestation input. */
export const attestCommandInputRegistration = {
    commandPath: "attest",
    schema: AttestCommandInputSchema,
    schemaFields: {
      "operand.name": "name",
      "option.json": "json",
      "option.new-root": "newRoot",
      "option.scope": "scope",
      "option.verification-evidence-ref": "verificationEvidenceRef",
      "option.expected-candidate": "expectedCandidate",
      "option.expected-subject": "expectedSubject",
    },
  } as const satisfies CommandInputRegistration;

/** Interaction policy for Candidate attestation. */
export const attestCommandInputPolicyDeclarations = [{
    commandPath: "attest",
    aliases: [],
    sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json",
      cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    })],
  }] satisfies readonly CommandInputDeclaration[];
