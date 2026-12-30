/**
 * the merge approval asked again, as each merge command's result carries it.
 *
 * an approval binds the head, the target, the merge method and its policy fingerprint. a merge result counts one ask
 * where it requires a new merge ask because one of those no longer binds what would land, and zero where it lands,
 * replays or retries under the approval. a base move alone changes none of the four, so it counts zero, unless the
 * refusal it causes can only be remedied by a reconcile that lands a new head. the identity names the approval and
 * whether it was asked again, so every result that asks it again is one count.
 *
 * @module
 */
import { z } from "zod";
import { landingMeasureFrame, landingMeasureIdentity } from "../../lib/landing-measure.js";
import { MergeMethodResolveResultSchema, type MergeMethodResolveResult } from "../review-gate/merge-method.js";

const MEASURE = "merge-approval-asked-again";
const EVENT = "approved binding compared at the merge";

export const ApprovalBindingMemberSchema = z.enum(["head", "target", "method", "policy"]);
export type ApprovalBindingMember = z.infer<typeof ApprovalBindingMemberSchema>;

/** the count's schema for one merge command */
export function approvalAskedAgainSchema<P extends string>(producer: P) {
  const frame = landingMeasureFrame({ measure: MEASURE, producer, event: EVENT, units: "asks" });
  return z.discriminatedUnion("status", [
    z.strictObject({ ...frame, status: z.literal("observed"), value: z.union([z.literal(0), z.literal(1)]),
      changed: z.array(ApprovalBindingMemberSchema) }),
    z.strictObject({ ...frame, status: z.literal("unavailable"), reason: z.string().trim().min(1) }),
  ]);
}

export const INTEGRATE_MERGE_PRODUCER = "arc integrate merge";
export const ERRAND_MERGE_PRODUCER = "arc errand merge";
export const CHECKPOINT_PRODUCER = "arc integrate checkpoint";
export const IntegrationApprovalAskedAgainSchema = approvalAskedAgainSchema(INTEGRATE_MERGE_PRODUCER);
export const ErrandApprovalAskedAgainSchema = approvalAskedAgainSchema(ERRAND_MERGE_PRODUCER);
export const CheckpointApprovalAskedAgainSchema = approvalAskedAgainSchema(CHECKPOINT_PRODUCER);

interface Target { repository: string; pullRequest: number; baseRef: string; headRef: string; headSha: string }

/** the binding members a change of target moved: its head, or the change request it lands through */
export function targetChanges(approved: Target, observed: Target | null | undefined): ApprovalBindingMember[] {
  if (observed === null || observed === undefined) return [];
  const retargeted = approved.repository.toLowerCase() !== observed.repository.toLowerCase()
    || approved.pullRequest !== observed.pullRequest || approved.baseRef !== observed.baseRef
    || approved.headRef !== observed.headRef;
  return [...(approved.headSha === observed.headSha ? [] : ["head" as const]), ...(retargeted ? ["target" as const] : [])];
}

/**
 * the binding members a resolved merge method moved, or null where the method could not be resolved
 *
 * @param approved - the method and policy the approval bound, with the repository and stack position resolved for it
 * @param observed - the method resolved at the merge
 */
export function methodChanges(approved: { method: string; policyFingerprint: string; repository?: string | null;
  stackPosition?: string }, observed: MergeMethodResolveResult): ApprovalBindingMember[] | null {
  if (observed.state !== "validated") return null;
  const policyMoved = observed.policyFingerprint !== approved.policyFingerprint
    || (approved.repository != null && observed.repository?.toLowerCase() !== approved.repository.toLowerCase())
    || (approved.stackPosition !== undefined && observed.stackPosition !== approved.stackPosition);
  return [...(observed.method === approved.method ? [] : ["method" as const]), ...(policyMoved ? ["policy" as const] : [])];
}

/**
 * the count one merge result carries
 *
 * @param producer - the merge command that compared the binding
 * @param binding - what names the approval, unchanged by anything the merge observes
 * @param changed - the binding members that no longer bind what would land, or why they could not be compared
 */
export function approvalAskedAgain<P extends string>(producer: P, binding: Record<string, unknown>,
  changed: readonly ApprovalBindingMember[] | { unavailable: string }) {
  const frame = { measure: MEASURE, producer, event: EVENT, units: "asks" } as const;
  if (!Array.isArray(changed)) {
    const { unavailable } = changed as { unavailable: string };
    return { ...frame, identity: landingMeasureIdentity(MEASURE, { binding, askedAgain: null }), status: "unavailable" as const,
      reason: unavailable };
  }
  const members = [...new Set(changed as readonly ApprovalBindingMember[])];
  const askedAgain = members.length > 0;
  return { ...frame, identity: landingMeasureIdentity(MEASURE, { binding, askedAgain }), status: "observed" as const,
    value: askedAgain ? 1 as const : 0 as const, changed: members };
}

const FinalObservationSchema = z.object({ observation: z.object({
  feasibility: z.object({ head: z.string() }),
  admission: z.object({ head: z.string(), repository: z.string(), changeRequest: z.number() }),
}) });
const differs = (left: unknown, right: unknown): boolean => typeof left === "string" && left !== right;

/** what a design unit's head-mismatch observed moving, read from the coordinates and facts its refusal names */
function headMismatchChanges(approved: Target | null, observed: Target | null,
  payload: Record<string, unknown>): ApprovalBindingMember[] {
  const changed = approved === null ? [] : targetChanges(approved, observed);
  if (differs(payload.approvedHead, payload.actualHead)) changed.push("head");
  if (differs(payload.configuredBase, payload.targetBase) || differs(payload.approvedRepository, payload.actualRepository)) {
    changed.push("target");
  }
  const final = FinalObservationSchema.safeParse(payload.final);
  if (approved !== null && final.success) {
    const { feasibility, admission } = final.data.observation;
    if (feasibility.head !== approved.headSha || admission.head !== approved.headSha) changed.push("head");
    if (admission.repository.toLowerCase() !== approved.repository.toLowerCase()
      || admission.changeRequest !== approved.pullRequest) changed.push("target");
  }
  return changed;
}

/** the method and policy a design unit's merge-method refusal names, or why they cannot be compared */
function integrationMethodChanges(payload: Record<string, unknown>): ApprovalBindingMember[] | { unavailable: string } {
  const approved = z.object({ method: z.string(), policyFingerprint: z.string(), repository: z.string().nullable(),
    stackPosition: z.string() }).safeParse(payload.approvedMergeMethod);
  const observed = MergeMethodResolveResultSchema.safeParse(payload.mergeMethod);
  const changed = approved.success && observed.success ? methodChanges(approved.data, observed.data) : null;
  return changed ?? { unavailable: "The merge method could not be resolved, so whether it moved is unknown." };
}

/** the refusals remedied only by a reconcile or a fix, either of which lands a head the approval does not name */
const HEAD_MUST_CHANGE: ReadonlySet<unknown> = new Set(["head-moved", "checks-failed", "drift-reconcile",
  "base-currentness-required", "base-reconcile-required"]);

interface IntegrationMergeOutcome {
  state: string;
  reason?: string;
  coordinates?: { approvedTarget: Target | null; observedTarget: Target | null };
  payload?: unknown;
}

/**
 * the count a design unit's merge result carries, read from the invalidation it names
 *
 * @param checkpointHandle - the approved checkpoint, which binds the head, target, method and policy
 * @param result - the merge result; a refusal that could not restore the lock still names the invalidation it followed
 */
export function integrationApprovalAskedAgain(checkpointHandle: string, result: IntegrationMergeOutcome) {
  const payload = (typeof result.payload === "object" && result.payload !== null ? result.payload : {}) as Record<string, unknown>;
  // a failed check that did not end the approval can pass on a rerun at the same head
  const kept = result.reason === "checks-failed" ? undefined : result.reason;
  const reason = result.state === "invalidated" ? result.reason : payload.invalidationReason ?? kept;
  const approved = result.coordinates?.approvedTarget ?? null;
  const changed = reason === "checkpoint-missing"
    ? { unavailable: "The approved checkpoint's composition is unavailable, so its binding cannot be compared." }
    : HEAD_MUST_CHANGE.has(reason) ? ["head" as const]
      : reason === "head-mismatch" ? headMismatchChanges(approved, result.coordinates?.observedTarget ?? null, payload)
        : reason === "merge-method-moved" ? integrationMethodChanges(payload)
          : [];
  return approvalAskedAgain(INTEGRATE_MERGE_PRODUCER, { checkpointHandle }, changed);
}

/** what names an Errand's approved merge request: its generation, target and merge method */
export function errandApprovalBinding(request: { identity: { generation: string }; approvedTarget: Target;
  mergeMethod: { method: string; policyFingerprint: string } }): Record<string, unknown> {
  return { generation: request.identity.generation, approvedTarget: request.approvedTarget, mergeMethod: request.mergeMethod };
}

/**
 * the count an Errand merge result carries, read from the invalidation it names
 *
 * @param request - the approved request
 * @param invalidation - the reason a new approval is required, with the target and method observed at the merge
 */
export function errandApprovalAskedAgain(request: Parameters<typeof errandApprovalBinding>[0], invalidation?: {
  reason: string; observedTarget: Target | null; observedMethod?: MergeMethodResolveResult;
}) {
  const { reason, observedTarget, observedMethod } = invalidation ?? { reason: undefined, observedTarget: null };
  const moved = targetChanges(request.approvedTarget, observedTarget);
  const method = observedMethod === undefined ? null : methodChanges({ ...request.mergeMethod,
    repository: request.approvedTarget.repository, stackPosition: "non-delivery" }, observedMethod);
  const changed = reason === "identity-moved" ? ["target" as const]
    : reason === "target-moved" ? (moved.length > 0 ? moved : ["target" as const])
      : reason === "merge-method-moved"
        ? method ?? { unavailable: "The merge method could not be resolved, so whether it moved is unknown." }
        : [];
  return approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(request), changed);
}
