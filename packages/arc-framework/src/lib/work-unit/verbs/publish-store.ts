/** Candidate-authorized publication over one prepared reconcile followed by one lifecycle batch. */
import type { StoreRefusal, StoreResult, Remedy } from "../../store/refusal.js";
import type { Mutation, RecordObservation } from "../../store/write.js";
import type { Store } from "../../store/contract.js";
import type { StoreRecord } from "../../store/read.js";
import { readWorkUnit, readLifecycleMetaFields, workUnitMetaPath } from "../../store/lifecycle-write.js";
import { checkAdvancingPause } from "../../store/lifecycle-pause.js";
import { executeTransition, type ExecuteTransitionContext } from "../lifecycle-executor.js";
import { linkedWorkBranch } from "../linked-work-branch.js";
import type { CurrentWuReconcileHost } from "../side-effects/discharge-dep-edges.js";
import { authorizeActivePublication, verifyPublicationWitnesses, type PublishParams, type PublishResult, type SubmissionAuthorization } from "./publish.js";
import { IntegrationBoundaryLocusV2Schema, projectPublicationBoundary } from "../../../scripts/review-gate/policy/integration-boundary-locus.js";
import type { IntegrationBoundaryLocusV2 } from "../../../scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { spineRemedy } from "../../../scripts/integration/spine-refusal.js";
import { changeRequestOpenContinuation } from "../../../scripts/review-gate/change-request.js";
import { recordReferences, type RecordReference } from "../../store/identity.js";
import { CandidateManagedRecordV1Schema } from "../../store/kinds/review/candidate/schema.js";
import { describeRecordConflicts } from "../../store/conflict-diagnostics.js";
import { isNativeTypedRefusal, nativeRefusalReport } from "../../store/native-refusal.js";
import { SingletonPublicationBoundarySchema, type SingletonPublicationBoundary } from "../../store/kinds/review/integration-boundary/singleton.js";
import { SubmissionBoundaryVersionConflictError } from "../../store/kinds/review/integration-boundary/access.js";
import { PublicationClaimRefusal } from "../../store/kinds/review/integration-boundary/publication.js";

type PublicationReject = (reason: string, refusal?: StoreRefusal, remedy?: Remedy) => Extract<PublishResult, { status: "rejected" }>;

/** Preserve Candidate authorization and reconcile ordering without deriving retired task fields. */
export async function runStorePublish(ctx: ExecuteTransitionContext & CurrentWuReconcileHost & { store: Store }, params: PublishParams): Promise<PublishResult> {
  const reject: PublicationReject = (reason, refusal, remedy = refusal?.remedy) => ({ status: "rejected", reason,
    ...(refusal === undefined ? {} : { refusal }),
    remedy: spineRemedy(reason, remedy?.text ?? "Repair the reported publication condition, then retry", remedy?.argv ?? ["arc", "publish", params.name]) });
  const readinessRemedy = prePublicationRemedy(params.name);
  const facts = await inspectPublication(ctx, params, reject);
  if (facts.status !== "ready") return facts;
  const { metaPath } = facts;
  const parsedBoundary = IntegrationBoundaryLocusV2Schema.safeParse(params.boundary);
  if (!parsedBoundary.success) return reject("Native publication requires a version-two readiness boundary. Run pre-publication review again.",
    undefined, readinessRemedy);
  const boundaryBasis = parsedBoundary.data;
  let authorized: SubmissionAuthorization;
  try { authorized = await authorizeStoredPublication(params, boundaryBasis); }
  catch (error) { return rejectStoreFailure(error, reject); }
  if (authorized.status === "refused") return reject(authorized.reason, undefined, readinessRemedy);
  const reconciled = await reconcilePublication(ctx, params, metaPath, facts.primary.reference, reject);
  if (reconciled.status !== "ready") return reconciled;
  const applied = reconciled.reconcile;
  const refreshed = await params.refreshCandidateAuthorization();
  const refreshFailure = refreshedCandidateFailure(params, refreshed);
  if (refreshFailure !== null) return reject(refreshFailure);
  const current = await inspectPublication(ctx, { ...params, ...refreshed, reference: facts.primary.reference }, reject);
  if (current.status !== "ready") return current;
  return commitPublication(ctx, params, { current, boundaryBasis, refreshed, applied, reject });
}

async function commitPublication(ctx: ExecuteTransitionContext & { store: Store }, params: PublishParams, input: {
  current: Extract<Awaited<ReturnType<typeof inspectPublication>>, { status: "ready" }>;
  boundaryBasis: IntegrationBoundaryLocusV2;
  refreshed: Awaited<ReturnType<PublishParams["refreshCandidateAuthorization"]>>;
  applied: Extract<PublishResult, { status: "published" }>["reconcile"];
  reject: PublicationReject;
}): Promise<PublishResult> {
  const { current, boundaryBasis, refreshed, applied, reject } = input;
  const readinessRemedy = prePublicationRemedy(params.name);
  const { branch, primary, metaPath } = current;
  let authorization: SubmissionAuthorization;
  try { authorization = await authorizeStoredPublication(params, boundaryBasis, refreshed); }
  catch (error) { return rejectStoreFailure(error, reject); }
  if (authorization.status === "refused") return reject(authorization.reason, undefined, readinessRemedy);
  const boundary = projectPublicationBoundary({ workUnit: params.name, branch, candidateId: refreshed.candidateId,
    candidateSubjectDigest: refreshed.candidateSubjectDigest, reservation: authorization.reservation, terminus: authorization.terminus,
    ...("readinessBinding" in boundaryBasis ? { readinessBinding: boundaryBasis.readinessBinding } : {}), changeRequest: null }, 2);
  if (params.preparePublicationClaim === undefined) return reject("Native publication claim preparation is unavailable. Re-enter publication through the lifecycle command.");
  const verified = await verifyPublicationWitnesses(params, ctx.store, primary.reference.owner);
  if (verified.status === "rejected") return verified;
  let claim: Mutation;
  try { claim = await params.preparePublicationClaim(boundary); }
  catch (error) { return rejectPublicationClaim(error, reject); }
  const outcome = await executeTransition(ctx, { verb: "publish", slug: params.name,
    inputs: { storeTransition: { primary, additionalWrites: [claim], observations: [current.candidateObservation, ...(verified.taskObservation === undefined ? [] : [verified.taskObservation])] }, softFields: { nextAction: params.nextAction ?? boundary.nextAction.interactionText } } });
  return outcome.status === "ok" ? { status: "published", outcome, metaPath, reconcile: applied, boundary, mergeGate: verified.mergeGate, verificationTask: verified.verificationTask } : outcome.status === "rejected" ? reject(outcome.message, outcome.refusal, outcome.remedy) : reject(outcome.message);
}

function refreshedCandidateFailure(params: Pick<PublishParams, "candidateId">,
  refreshed: Awaited<ReturnType<PublishParams["refreshCandidateAuthorization"]>>): string | null {
  if (typeof refreshed.candidateVersion !== "string") {
    return "The checked Candidate version is unavailable. Re-enter publication through the lifecycle command.";
  }
  return refreshed.candidateId !== params.candidateId || !refreshed.candidateCurrent
    ? "Reconcile invalidated the Candidate; re-attest it." : null;
}

/** Send a publication whose readiness no longer holds back to pre-publication review. */
function prePublicationRemedy(name: string): Remedy {
  return { text: "Resolve pre-publication review, then retry publication.", argv: ["arc", "review", "pre-publication", name] };
}

/** Reject an off-branch store's refusal whole, and a project-identity or owner failure with its remedy; rethrow others. */
function rejectStoreFailure(error: unknown, reject: PublicationReject): Extract<PublishResult, { status: "rejected" }> {
  const report = nativeRefusalReport(error);
  if (report === null) throw error;
  return report.refusal === undefined ? reject(report.condition, undefined, report.remedy) : reject(report.condition, report.refusal);
}

/** Reject a refused claim with its own remedy, a native typed refusal whole, or any other failure as it is. */
function rejectPublicationClaim(error: unknown, reject: PublicationReject): Extract<PublishResult, { status: "rejected" }> {
  if (error instanceof PublicationClaimRefusal) return reject(error.condition, undefined, error.remedy);
  if (isNativeTypedRefusal(error)) return rejectStoreFailure(error, reject);
  return reject(`The publication claim failed: ${String(error)}`);
}

type ReconciledPublication = { status: "ready"; reconcile: Extract<PublishResult, { status: "published" }>["reconcile"] }
  | Extract<PublishResult, { status: "rejected" | "reconcile-failed" | "reconcile-pending" }>;

async function reconcilePublication(ctx: CurrentWuReconcileHost, params: Pick<PublishParams, "name" | "allowAdvisories">, metaPath: string,
  reference: RecordReference, reject: PublicationReject): Promise<ReconciledPublication> {
  const prepared = await ctx.currentWuReconcile.prepare({ slug: params.name, metaPath, reference });
  if (prepared.status === "conflict") return reject(`Current design-unit reconcile refused: ${prepared.reason}`);
  const applied = await ctx.currentWuReconcile.apply(prepared.prepared);
  if (applied.status === "conflict") {
    const reason = applied.refusal?.condition ?? applied.reason;
    const remedy = applied.remedy ?? applied.refusal?.remedy;
    return { status: "reconcile-failed", metaPath, reconcile: applied, reason,
      remedy: spineRemedy(reason, remedy?.text ?? "Prepare the design unit again",
        remedy?.argv ?? ["arc", "design-unit", "reconcile", params.name, "--apply"]) };
  }
  if (applied.status !== "clean" && applied.prepared.plan.advisories.length > 0 && params.allowAdvisories !== true) {
    return { status: "reconcile-pending", metaPath, reconcile: applied, reason: "Reconcile advisories require review.",
      remedy: spineRemedy("Reconcile advisories remain", "Inspect the reconcile", ["arc", "design-unit", "reconcile", params.name]) };
  }
  return { status: "ready", reconcile: applied };
}

async function authorizeStoredPublication(params: PublishParams, boundary: IntegrationBoundaryLocusV2,
  candidate: Pick<PublishParams, "candidateId" | "candidateSubjectDigest"> = params): Promise<SubmissionAuthorization> {
  const currentReadinessBinding = boundary.locus === "candidate-publish-ready" || boundary.locus === "publication-pending"
    ? await params.readReadinessBinding?.() : undefined;
  return authorizeActivePublication({ ...candidate, boundary, currentReadinessBinding });
}

async function inspectPublication(ctx: ExecuteTransitionContext & { store: Store }, params: PublishParams,
  reject: PublicationReject): Promise<
  { status: "ready"; branch: string; metaPath: string; primary: StoreRecord; candidateObservation: RecordObservation }
  | Extract<PublishResult, { status: "rejected" | "unchanged" }>> {
  const inspection = await inspectPublicationUnit(ctx, params, reject);
  if (inspection.status === "rejected") return inspection;
  const { primary, meta, metaPath, branch } = inspection;
  const candidate = await readPublicationCandidate(ctx.store, primary);
  if (candidate.status === "refused") return reject(candidate.refusal.condition, candidate.refusal);
  if (!params.candidateCurrent || candidate.result?.candidateId !== params.candidateId) return reject("The current Candidate identity is absent or stale; re-attest it.");
  if (params.candidateVersion !== undefined && params.candidateVersion !== candidate.result.observation.expected?.version) {
    return reject("The Candidate changed after its checked version was read. Recompute Candidate authorization, then retry.");
  }
  if (meta.state === "Shipped" || (meta.state === "Integrating" && meta.currentWorkflow === "integrate-work-unit")) {
    return resumeIntegratingPublication(params, { branch, store: ctx.store, owner: primary.reference.owner }, reject);
  }
  return { status: "ready", branch, metaPath, primary, candidateObservation: candidate.result.observation };
}

async function readPublicationCandidate(store: Store, primary: StoreRecord): Promise<StoreResult<
  { candidateId: string; observation: RecordObservation } | null>> {
  const reference = recordReferences["review/candidate"](primary.reference.owner);
  const read = await store.read({ reference });
  if (read.status === "refused") return read.refusal.code === "not-found" ? { status: "ok", result: null } : read;
  const parsed = CandidateManagedRecordV1Schema.safeParse(read.result.fields);
  if (parsed.success && parsed.data.attestation.workUnit === primary.reference.owner.name && read.result.conflicts.length === 0) {
    return { status: "ok", result: { candidateId: parsed.data.attestation.candidateId,
      observation: { reference: read.result.reference, expected: { version: read.result.version, conflicts: read.result.conflicts } } } };
  }
  return { status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference,
    rule: "publication.candidate", condition: `Candidate authority is unreadable.${describeRecordConflicts(read.result.conflicts)}`,
    remedy: { text: "Repair the Candidate record or resolve its named conflicts, then retry publication." } } };
}

async function resumeIntegratingPublication(params: PublishParams, context: {
  branch: string; store: Store; owner: StoreRecord["reference"]["owner"];
}, reject: PublicationReject):
  Promise<Extract<PublishResult, { status: "rejected" | "unchanged" }>> {
  const parsed = IntegrationBoundaryLocusV2Schema.safeParse(params.boundary);
  if (!parsed.success) return reject("Native publication requires a version-two readiness boundary. Run pre-publication review again.", undefined,
    prePublicationRemedy(params.name));
  const boundary = parsed.data;
  if (boundary.candidateId !== params.candidateId || boundary.candidateSubjectDigest !== params.candidateSubjectDigest) {
    return reject("Publication boundary belongs to a different Candidate.");
  }
  if (boundary.locus === "hosted-review-pending" || boundary.locus === "delivery-status-required") return { status: "unchanged", boundary };
  let authorization: SubmissionAuthorization;
  try { authorization = await authorizeStoredPublication(params, boundary); }
  catch (error) { return rejectStoreFailure(error, reject); }
  if (authorization.status === "refused") return reject(authorization.reason, undefined, prePublicationRemedy(params.name));
  const verified = await verifyPublicationWitnesses(params, context.store, context.owner);
  if (verified.status === "rejected") return verified;
  const evidence = { mergeGate: verified.mergeGate, verificationTask: verified.verificationTask };
  if (boundary.locus === "publication-pending") return { status: "unchanged", boundary, ...evidence };
  return { status: "unchanged", ...evidence, boundary: projectPublicationBoundary({ workUnit: params.name, branch: context.branch,
    candidateId: params.candidateId, candidateSubjectDigest: params.candidateSubjectDigest,
    reservation: authorization.reservation, terminus: authorization.terminus, changeRequest: null,
    ...("readinessBinding" in boundary ? { readinessBinding: boundary.readinessBinding } : {}) }, 2) };
}


async function inspectPublicationUnit(ctx: ExecuteTransitionContext & { store: Store },
  params: Pick<PublishParams, "reference" | "name">, reject: PublicationReject) {
  const read = params.reference === undefined ? await readWorkUnit(ctx.store, params.name)
    : await ctx.store.read({ reference: params.reference });
  if (read.status === "refused") return reject(read.refusal.condition, read.refusal);
  const parsed = readLifecycleMetaFields(read.result);
  if (parsed.status === "refused") return reject(parsed.refusal.condition, parsed.refusal);
  const meta = parsed.result, metaPath = await workUnitMetaPath(ctx.cwd, read.result);
  if (meta.state !== "Active" && meta.state !== "Integrating" && meta.state !== "Shipped") return reject(
    "Publication requires an Active, Integrating, or Shipped design unit.",
  );
  const pause = await checkAdvancingPause(ctx.store, params.name, read.result);
  if (pause.status === "rejected") return reject(pause.reason, pause.refusal, pause.remedy);
  const branch = await linkedWorkBranch(ctx, read.result);
  if (branch === null) return reject("The design unit has no unambiguous branch link; activate its work branch first.");
  return { status: "ready" as const, primary: read.result, meta, branch, metaPath };
}

interface SingletonPublishParams extends Pick<PublishParams, "name" | "reference" | "nextAction" | "allowAdvisories"> {
  boundary: SingletonPublicationBoundary;
  mergeGate: NonNullable<PublishParams["mergeGate"]>;
  readHead(): Promise<string>;
  readClosureBlocker?(): Promise<string | undefined>;
  prepareClaim(boundary: SingletonPublicationBoundary): Promise<Mutation>;
}

/** publish the observed singleton head or replay its exact claim */
export async function runSingletonStorePublish(ctx: ExecuteTransitionContext & CurrentWuReconcileHost & { store: Store },
  params: SingletonPublishParams): Promise<PublishResult<SingletonPublicationBoundary>> {
  const reject: PublicationReject = (reason, refusal, remedy = refusal?.remedy ?? prePublicationRemedy(params.name)) => ({
    status: "rejected", reason, ...(refusal === undefined ? {} : { refusal }),
    remedy: spineRemedy(reason, remedy.text, remedy.argv ?? ["arc", "publish", params.name]),
  });
  const observed = await inspectPublicationUnit(ctx, params, reject);
  if (observed.status === "rejected") return observed;
  if (params.boundary.locus === "review-pending") return reject("The design unit has no settled publication readiness.");
  const replay = observed.meta.state === "Shipped" || observed.meta.state === "Integrating";
  const reconciled = replay ? null : await reconcilePublication(ctx, params, observed.metaPath, observed.primary.reference, reject);
  if (reconciled !== null && reconciled.status !== "ready") return reconciled;
  const latest = replay ? observed : await inspectPublicationUnit(ctx, params, reject);
  if (latest.status === "rejected") return latest;
  return claimSingletonPublication(ctx, params, { latest, replay, reconcile: reconciled?.reconcile, reject });
}

async function claimSingletonPublication(ctx: ExecuteTransitionContext & { store: Store }, params: SingletonPublishParams, input: {
  latest: Extract<Awaited<ReturnType<typeof inspectPublicationUnit>>, { status: "ready" }>;
  replay: boolean;
  reconcile?: Extract<PublishResult, { status: "published" }>["reconcile"];
  reject: PublicationReject;
}): Promise<PublishResult<SingletonPublicationBoundary>> {
  const { latest, replay, reconcile, reject } = input;
  const { primary, metaPath } = latest;
  if (await params.readHead() !== params.boundary.headSha) return reject("The checkout moved after pre-publication readiness.");
  const boundary = SingletonPublicationBoundarySchema.parse({ ...params.boundary, locus: "publication-claimed",
    nextAction: { kind: "continue-publication", command: `arc review pre-publication ${params.name}`,
      interactionText: "Check the reviews against the base again, then push the published head and open or resume its change request." } });
  const verified = await verifyPublicationWitnesses({ ...params, requireClosedVerificationTask: true }, ctx.store, primary.reference.owner);
  if (verified.status === "rejected") return verified;
  const blocker = await params.readClosureBlocker?.();
  if (blocker !== undefined) return reject("Review closure remains open.", undefined,
    { text: blocker, argv: ["arc", "publish", params.name] });
  let claim: Mutation;
  try {
    claim = await params.prepareClaim(boundary);
  } catch (error) {
    if (error instanceof SubmissionBoundaryVersionConflictError) return reject("The publication boundary moved while claiming it.");
    return rejectPublicationClaim(error, reject);
  }
  if (await params.readHead() !== boundary.headSha) return reject("The checkout moved while claiming publication.");
  const observations = verified.taskObservation === undefined ? [] : [verified.taskObservation];
  const continuation = changeRequestOpenContinuation("The design unit is published at this head.",
    { headRef: latest.branch, headSha: boundary.headSha, sources: boundary.reservation?.sources });
  const evidence = { mergeGate: verified.mergeGate, verificationTask: verified.verificationTask, continuation };
  if (replay) {
    const written = await ctx.store.batch({
      writes: [claim], observations: [...observations, { reference: primary.reference,
        expected: { version: primary.version, conflicts: primary.conflicts } }], provenance: { verb: "publish", lifecycleAction: "publish" },
    });
    return written.status === "ok" ? { status: "unchanged", boundary, ...evidence }
      : reject(written.refusal.condition, written.refusal);
  }
  if (reconcile === undefined || latest.meta.state !== "Active") return reject("The design unit moved during publication.");
  const outcome = await executeTransition(ctx, { verb: "publish", slug: params.name, inputs: {
    storeTransition: { primary, additionalWrites: [claim], observations }, softFields: { nextAction: params.nextAction ?? boundary.nextAction.interactionText },
  } });
  if (outcome.status === "ok") return { status: "published", outcome, metaPath, reconcile, boundary, ...evidence };
  return outcome.status === "rejected" ? reject(outcome.message, outcome.refusal, outcome.remedy) : reject(outcome.message);
}
