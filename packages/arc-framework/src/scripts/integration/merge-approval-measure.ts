/**
 * the merge approval asked again, as each merge command's result carries it.
 *
 * an approval binds the head, the target and the merge method. a design unit's also binds the unit's record, with the
 * lifecycle it shows, and the settlement its checkpoint saved; a delivery's ends on those too, without counting them. a
 * delivery's also binds the policy fingerprint its method was resolved under, and so does an Errand's given ahead. a merge
 * result counts one ask where it requires a new merge ask because one of those no longer binds what would land, and zero
 * where it lands, replays or retries under the approval. outside a delivery, a lock that could not be put back counts zero
 * whatever it followed, since the next attempt compares again. a base move alone changes none of them, so it counts zero,
 * unless the refusal it causes can only be remedied by a reconcile that lands a new head. the identity names the approval
 * and whether it was asked again, so every result that asks it again is one count.
 *
 * @module
 */
import { z } from "zod";
import { landingMeasureFrame, landingMeasureIdentity } from "../../lib/landing-measure.js";
import { lockRefusalChange } from "../review-gate/merge-lock-refusal.js";
import { MergeMethodResolveResultSchema, type MergeMethodResolveResult } from "../review-gate/merge-method.js";

const MEASURE = "merge-approval-asked-again";
const EVENT = "approved binding compared at the merge";

export const ApprovalBindingMemberSchema = z.enum(["head", "target", "method", "policy", "record", "settlement"]);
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
 * @param approved - the method the approval bound, with the repository and stack position resolved for it, and the policy
 *   fingerprint where the approval binds that too
 * @param observed - the method resolved at the merge
 */
export function methodChanges(approved: { method: string; policyFingerprint?: string; repository?: string | null;
  stackPosition?: string }, observed: MergeMethodResolveResult): ApprovalBindingMember[] | null {
  if (observed.state !== "validated") return null;
  const policyMoved = (approved.policyFingerprint !== undefined && observed.policyFingerprint !== approved.policyFingerprint)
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
function integrationMethodChanges(payload: Record<string, unknown>, outsideDelivery: boolean): ApprovalBindingMember[] | { unavailable: string } {
  const approved = z.object({ method: z.string(), policyFingerprint: z.string(), repository: z.string().nullable(),
    stackPosition: z.string() }).safeParse(payload.approvedMergeMethod);
  const observed = MergeMethodResolveResultSchema.safeParse(payload.mergeMethod);
  if (outsideDelivery && observed.success && observed.data.state === "blocked" && forbidsMethod(observed.data)) return ["method"];
  const changed = approved.success && observed.success ? methodChanges(outsideDelivery
    ? { ...approved.data, policyFingerprint: undefined } : approved.data, observed.data) : null;
  return changed ?? { unavailable: "The merge method could not be resolved, so whether it moved is unknown." };
}

/** whether the branch answered that the approved method cannot be used, rather than leaving its rules unread */
export function forbidsMethod({ reason }: Extract<MergeMethodResolveResult, { state: "blocked" }>): boolean {
  return reason === "method-disallowed" || reason === "merge-queue";
}

const LockRefusalSchema = z.object({ diagnostics: z.array(z.object({ code: z.string(), message: z.string() })) });

/** what a refused release shows has changed */
function lockChanges(payload: Record<string, unknown>): ApprovalBindingMember[] {
  const change = lockRefusalChange(LockRefusalSchema.safeParse(payload.release).data?.diagnostics);
  return change === null ? [] : [change];
}

/** the members only an approval outside a delivery is counted by, for each refusal that names one */
const OWN_MEMBERS: ReadonlyMap<unknown, ApprovalBindingMember> = new Map([
  ["record-moved", "record"], ["lifecycle-moved", "record"], ["settlement-invalidated", "settlement"],
]);

/** the refusals remedied only by a reconcile or a fix, either of which lands a head the approval does not name */
const HEAD_MUST_CHANGE: ReadonlySet<unknown> = new Set(["head-moved", "checks-failed", "drift-reconcile",
  "base-currentness-required", "base-reconcile-required"]);

interface IntegrationMergeOutcome {
  state: string;
  reason?: string;
  coordinates?: { approvedTarget: Target | null; observedTarget: Target | null };
  payload?: unknown;
}

/** what a design unit's merge result shows has changed, or why that cannot be told */
function integrationChanges(reason: unknown, { coordinates }: IntegrationMergeOutcome, payload: Record<string, unknown>,
  outsideDelivery: boolean): readonly ApprovalBindingMember[] | { unavailable: string } {
  if (HEAD_MUST_CHANGE.has(reason)) return ["head"];
  const own = outsideDelivery ? OWN_MEMBERS.get(reason) : undefined;
  if (own !== undefined) return [own];
  switch (reason) {
    case "checkpoint-missing":
      return { unavailable: "The approved checkpoint's composition is unavailable, so its binding cannot be compared." };
    case "head-mismatch": return headMismatchChanges(coordinates?.approvedTarget ?? null, coordinates?.observedTarget ?? null, payload);
    case "merge-method-moved": return integrationMethodChanges(payload, outsideDelivery);
    case "release-blocked": return outsideDelivery ? lockChanges(payload) : [];
    default: return [];
  }
}

/**
 * the count a design unit's merge result carries, read from the invalidation it names
 *
 * @param checkpointHandle - the approved checkpoint, which binds what the approval covers
 * @param result - the merge result; a delivery's refusal that could not restore the lock still names the invalidation it
 *   followed
 * @param outsideDelivery - whether the checkpoint is a design unit's outside a delivery, which the result does not say
 */
export function integrationApprovalAskedAgain(checkpointHandle: string, result: IntegrationMergeOutcome, outsideDelivery: boolean) {
  const payload = (typeof result.payload === "object" && result.payload !== null ? result.payload : {}) as Record<string, unknown>;
  // a failed check that did not end the approval can pass on a rerun at the same head
  const kept = result.reason === "checks-failed" ? undefined : result.reason;
  const followed = outsideDelivery ? undefined : payload.invalidationReason;
  const reason = result.state === "invalidated" ? result.reason : followed ?? kept;
  return approvalAskedAgain(INTEGRATE_MERGE_PRODUCER, { checkpointHandle }, integrationChanges(reason, result, payload, outsideDelivery));
}

/** what names an Errand's approved merge request: its generation, target and merge method */
export function errandApprovalBinding(request: { identity: { generation: string }; approvedTarget: Target;
  mergeMethod: { method: string; policyFingerprint: string } }): Record<string, unknown> {
  return { generation: request.identity.generation, approvedTarget: request.approvedTarget, mergeMethod: request.mergeMethod };
}

/** what a method resolved at the merge changes in an Errand's approval, or null where it could not be resolved */
function errandMethodChanges({ approvedTarget: { repository }, mergeMethod: { method } }: Parameters<typeof errandApprovalBinding>[0],
  observed: MergeMethodResolveResult): ApprovalBindingMember[] | null {
  return observed.state === "blocked" && forbidsMethod(observed) ? ["method"]
    : methodChanges({ method, repository, stackPosition: "non-delivery" }, observed);
}

/**
 * the count an Errand merge result carries, read from the invalidation it names
 *
 * @param request - the approved request
 * @param invalidation - the reason a new approval is required, with the target and method observed at the merge, or the
 *   member shown to differ where the target it has now was not read
 */
export function errandApprovalAskedAgain(request: Parameters<typeof errandApprovalBinding>[0], invalidation?: {
  reason: string; observedTarget: Target | null; observedMethod?: MergeMethodResolveResult; shown?: ApprovalBindingMember;
}) {
  const { reason, observedTarget, observedMethod, shown } = invalidation ?? { reason: undefined, observedTarget: null };
  const moved = shown === undefined ? targetChanges(request.approvedTarget, observedTarget) : [shown];
  const method = observedMethod === undefined ? null : errandMethodChanges(request, observedMethod);
  const changed = reason === "identity-moved" ? ["target" as const]
    : reason === "target-moved" ? (moved.length > 0 ? moved : ["target" as const])
      : reason === "merge-method-moved"
        ? method ?? { unavailable: "The merge method could not be resolved, so whether it moved is unknown." }
        : [];
  return approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(request), changed);
}

/**
 * the count of an approval given ahead whose policy changed, beside whatever else the result found changed. nobody has looked
 * at the pull request since that policy was shown, so it counts even where it still allows the method.
 */
export function errandPolicyAskedAgain(request: Parameters<typeof errandApprovalBinding>[0], counted?: ReturnType<typeof errandApprovalAskedAgain>) {
  return approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(request), [...(counted?.status === "observed" ? counted.changed : []), "policy"]);
}
