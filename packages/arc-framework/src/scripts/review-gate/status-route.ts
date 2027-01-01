/** Preserve the public review-status route across member targeting and recovery. */
import { quoteShellArgument } from "../../lib/release/commit-message-retry.js";
import { renderRemedyArgument, spineRemedy, type SpineRemedy } from "../integration/spine-refusal.js";
import type { ChangeRequestTargetRef } from "./change-request.js";
import type { ReviewCoverageSelectionAction } from "./policy/review-coverage-selection.js";
import type { HostedReservationDischarge } from "./policy/hosted-reservation-support.js";
import type { ReviewStatusPolicyJudgment } from "./status-judgment.js";

/** The caller's original status scope, before delivery selects a member. */
export type ReviewStatusRoute = { readonly kind: "work-unit"; readonly workUnitId: string }
  | { readonly kind: "target"; readonly target: ChangeRequestTargetRef };

/** Compose the status command for the same public scope. */
export function reviewStatusRouteArgv(route: ReviewStatusRoute): string[] {
  return ["arc", "review", "status", ...(route.kind === "work-unit"
    ? ["--work-unit", route.workUnitId] : ["--target", JSON.stringify(route.target)])];
}

/** the status command again for one exact target, once its reported condition is met */
export function reviewStatusRetryRemedy(target: ChangeRequestTargetRef, condition?: string): SpineRemedy {
  return spineRemedy(
    "Review status must be recomposed from an exact current target.",
    condition === undefined ? "Resolve the reported condition, then re-run" : `${condition} After addressing it, re-run`,
    reviewStatusRouteArgv({ kind: "target", target }),
  );
}

/** carry the supplied judgments through a printed status retry with any explicit corrections */
export function carryReviewStatusRetry(remedy: SpineRemedy, judgment: ReviewStatusPolicyJudgment): SpineRemedy {
  if (remedy.argv.slice(0, 3).join(" ") !== "arc review status" || remedy.argv.includes("--help")) return remedy;
  const options = [["--additional-pass", JSON.stringify(judgment.additionalPassAuthorization)],
    ["--ceiling-override", JSON.stringify(judgment.ceilingOverride)], ["--coverage", judgment.coverage],
    ["--source", judgment.sourceId], ["--local-code-reader-unavailable", judgment.localCodeReaderUnavailable]] as const;
  const extra = options.flatMap(([flag, value]) =>
    value === undefined || remedy.argv.includes(flag) ? [] : value === true ? [flag] : [flag, value]);
  if (extra.length === 0) return remedy;
  const argv = [...remedy.argv, ...extra];
  const command = (args: string[]) => `\`${args.map(renderRemedyArgument).join(" ")}\``;
  return { ...remedy, argv, text: remedy.text.replace(command(remedy.argv), () => command(argv)) };
}

/** Render one executable status retry with literal argument quoting. */
export function reviewStatusRouteCommand(route: ReviewStatusRoute, options: readonly string[] = []): string {
  return [...reviewStatusRouteArgv(route), ...options].map(argument => /^[A-Za-z0-9_./:@+-]+$/u.test(argument)
    ? argument : quoteShellArgument(argument)).join(" ");
}

/** Add executable continuations for the listed choices using the caller's original scope. */
export function routeReviewCoverageOffer(action: ReviewCoverageSelectionAction, route: ReviewStatusRoute): ReviewCoverageSelectionAction {
  const retries = action.choices.map(choice => `For ${choice.coverage === "incremental" ? "a fix check" : "a complete pass"}, re-run `
    + `\`${reviewStatusRouteCommand(route, ["--source", choice.sourceId, "--coverage", choice.coverage])}\`.`).join(" ");
  const paragraphs = action.interactionText.split("\n\n");
  const question = paragraphs.length > 1 ? paragraphs.pop() : undefined;
  return { ...action, interactionText: [...paragraphs, retries, question].join("\n\n").trim() };
}

/** Preserve discharge evidence while routing any pending coverage offer at the status boundary. */
export function routeDischargeCoverageOffer<T extends HostedReservationDischarge>(discharge: T, route?: ReviewStatusRoute): T {
  const action = discharge.coverageSelectionAction;
  return action === undefined ? discharge : { ...discharge, coverageSelectionAction: routeReviewCoverageOffer(action,
    route ?? { kind: "work-unit", workUnitId: action.workUnitId }) };
}
