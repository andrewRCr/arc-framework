/** Validate original ordinary grant inputs before any native decision write. */
import { consistentReviewDecisionReference as referenceKey } from "../policy/review-grant-references.js";
import type { CanonicalDigest } from "../../../lib/kernel/index.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { ReviewLaneJudgmentSchema } from "../policy/review-policy-driver.js";
import { ReviewCeilingOverrideSchema } from "../policy/review-ceiling-override.js";
import { ReviewAdditionalPassAuthorizationSchema } from "../policy/review-additional-pass.js";
import type { NativeExtraPassInput } from "./native-extra-pass.js";

export type ExtraPassChoice = Extract<ReviewDecision["choice"], { kind: "extra-pass" }>;
export interface RequestedExtraPass { choice: ExtraPassChoice; decisionKey?: CanonicalDigest }

/** Refuse invalid authority with a repair route rather than replacing it with a fresh judgment. */
export function refuseExtraPass(reason: string): never {
  throw Object.assign(new Error(`${reason} Supply a matching live decision reference or repair the grant and retry.`), { code: "invalid-input" });
}

/** name the lane's current head binding and pass position for an additional grant */
export function refuseAdditionalPassBinding({ completedPasses, nextLogicalPass }:
  Pick<NativeExtraPassInput, "completedPasses" | "nextLogicalPass">): never {
  refuseExtraPass(`Bind the additional judgment to the current standard-lane head with completedPasses ${completedPasses} `
    + `and nextPass ${nextLogicalPass ?? completedPasses + 1}.`);
}

function binding(full: { target: NativeExtraPassInput["policyTarget"] } | undefined):
  { kind: "call-target" } | { kind: "policy-target"; repository: string; pullRequest: number | null } {
  return full === undefined ? { kind: "call-target" }
    : { kind: "policy-target", repository: full.target.repository, pullRequest: full.target.pullRequest };
}

function validateTarget(input: NativeExtraPassInput, full: { target: NativeExtraPassInput["policyTarget"]; lane: string }, kind: string): void {
  const left = full.target, right = input.policyTarget;
  const matchesRepository = kind === "additional" ? left.repository.toLowerCase() === right.repository.toLowerCase()
    : left.repository === right.repository;
  if (!matchesRepository || left.pullRequest !== right.pullRequest || left.headSha !== right.headSha || full.lane !== input.lane) {
    refuseExtraPass("The full extra-pass target or lane does not match the current policy target.");
  }
}

function ceilingRequest(input: NativeExtraPassInput): RequestedExtraPass | undefined {
  const full = input.ceilingOverride === undefined ? undefined : ReviewCeilingOverrideSchema.parse(input.ceilingOverride);
  const targetless = input.judgment?.ceilingOverride;
  if (full !== undefined) validateTarget(input, full, "ceiling");
  if (full !== undefined && targetless !== undefined && (full.exhaustedPassCount !== targetless.exhaustedPassCount
    || full.nextPass !== targetless.nextPass)) refuseExtraPass("Full and targetless ceiling grant values disagree.");
  const key = referenceKey(full, targetless), value = full ?? targetless;
  if (value === undefined) return;
  const conditional = full?.conditionalPassAuthorizationId ?? targetless?.conditionalPassAuthorizationId;
  if (conditional !== undefined) {
    if (key !== undefined || (full?.conditionalPassAuthorizationId !== undefined && targetless?.conditionalPassAuthorizationId !== undefined
      && full.conditionalPassAuthorizationId !== targetless.conditionalPassAuthorizationId)) refuseExtraPass("Ceiling grant references disagree.");
    return;
  }
  if ((value.exhaustedPassCount !== input.completedPasses && value.exhaustedPassCount + 1 !== input.completedPasses)
    || value.nextPass !== projectedCeilingPass(input, value.exhaustedPassCount)) {
    refuseExtraPass(`Bind a new ceiling judgment to the current completed count with exhaustedPassCount ${input.completedPasses} `
      + `and nextPass ${projectedCeilingPass(input, input.completedPasses)}.`);
  }
  return { choice: { kind: "extra-pass", passCount: value.exhaustedPassCount,
    precondition: { kind: "ceiling", targetBinding: binding(full) } }, ...(key === undefined ? {} : { decisionKey: key }) };
}

function additionalRequest(input: NativeExtraPassInput): RequestedExtraPass | undefined {
  const full = input.additionalPassAuthorization === undefined ? undefined : ReviewAdditionalPassAuthorizationSchema.parse(input.additionalPassAuthorization);
  const targetless = input.judgment?.additionalPassAuthorization;
  if (full !== undefined) validateTarget(input, full, "additional");
  if (full !== undefined && targetless !== undefined && (full.completedPasses !== targetless.completedPasses
    || full.nextPass !== targetless.nextPass || full.precedingProducerId !== targetless.precedingProducerId
    || full.target.headSha !== targetless.headSha)) refuseExtraPass("Full and targetless additional grant values disagree.");
  const key = referenceKey(full, targetless), value = full ?? targetless;
  if (value === undefined) return;
  const headSha = full?.target.headSha ?? targetless?.headSha;
  if (value.basis !== undefined) refuseExtraPass("Use a held-pass basis from the linked singleton or full Errand checkout.");
  if (value.precedingProducerId === undefined) refuseExtraPass("Supply the additional pass producer.");
  // an already consumed judgment names the old pass even when allocation has moved ahead
  if (key === undefined && alreadyConsumedAdditionalPass(input, value, headSha)) return;
  if (input.lane !== "standard" || value.nextPass !== (input.nextLogicalPass ?? value.completedPasses + 1)
    || headSha !== input.subject.headSha || value.completedPasses !== input.completedPasses) {
    refuseAdditionalPassBinding(input);
  }
  const refusedAfter = key !== undefined && input.refusedAfter?.producerId === value.precedingProducerId
    ? input.refusedAfter : undefined;
  return { choice: { kind: "extra-pass", passCount: refusedAfter?.completedPasses ?? value.completedPasses,
    precondition: { kind: "additional", precedingProducerId: value.precedingProducerId, targetBinding: binding(full) } },
    ...(key === undefined ? {} : { decisionKey: key }) };
}

function alreadyConsumedAdditionalPass(input: NativeExtraPassInput, value: { completedPasses: number; nextPass: number },
  headSha: string | undefined): boolean {
  if (input.lane !== "standard" || value.completedPasses >= input.completedPasses) return false;
  return input.terminalLogicalPass === undefined ? value.nextPass === (input.nextLogicalPass ?? value.completedPasses + 1)
    : headSha === input.subject.headSha && value.nextPass <= input.terminalLogicalPass;
}

/** Normalize full and targetless forms together, retaining the original full binding for new grants. */
export function requestedExtraPasses(input: NativeExtraPassInput): RequestedExtraPass[] {
  const parsed = { ...input, judgment: input.judgment === undefined ? undefined : ReviewLaneJudgmentSchema.parse(input.judgment) };
  return [ceilingRequest(parsed), additionalRequest(parsed)].filter((value): value is RequestedExtraPass => value !== undefined);
}
/** resolve the admitted terminal ordinal for a spent ceiling grant, or the next allocation for a live one */
export function projectedCeilingPass(input: Pick<NativeExtraPassInput, "completedPasses" | "nextLogicalPass" | "terminalLogicalPass">,
  exhaustedPassCount: number): number {
  const logicalPass = exhaustedPassCount < input.completedPasses ? input.terminalLogicalPass : input.nextLogicalPass;
  return logicalPass ?? exhaustedPassCount + 1;
}
