/** bind the fresh base observation to one local preparation invocation */
import { LocalTargetDerivationError } from "../hosts/local/repository-target.js";
import type { LocalPrepareDependencies } from "./local-prepare.js";

/** share the pinned tip across derivation, native judgments and Candidate correction proof */
export function bindLocalPrepareObservation(dependencies: LocalPrepareDependencies): LocalPrepareDependencies {
  const { readBaseTip } = dependencies;
  if (readBaseTip === undefined) return dependencies;
  let observation: { baseRef: string; tip: Promise<string> } | undefined;
  const readObservedBaseTip = (baseRef: string): Promise<string> => {
    observation ??= { baseRef, tip: readBaseTip(baseRef) };
    if (observation.baseRef !== baseRef) {
      throw new LocalTargetDerivationError("unavailable-base-tip", "The configured base branch changed during preparation. Retry local review preparation.");
    }
    return observation.tip;
  };
  const deriveTarget: LocalPrepareDependencies["deriveTarget"] = (repositoryId, member) =>
    dependencies.deriveTarget(repositoryId, member, readObservedBaseTip);
  const { resolvePassJudgments, readComparisonOrder } = dependencies;
  return { ...dependencies, deriveTarget, readBaseTip: readObservedBaseTip,
    readComparisonOrder: readComparisonOrder === undefined ? undefined
      : target => readComparisonOrder(target, () => readObservedBaseTip(target.baseRef)),
    resolvePassJudgments: resolvePassJudgments === undefined ? undefined
      : request => resolvePassJudgments(request, deriveTarget),
    validatePolicyAdmission: input => dependencies.validatePolicyAdmission({ ...input,
      readObservedBaseTip: () => readObservedBaseTip(input.target.baseRef) }) };
}
