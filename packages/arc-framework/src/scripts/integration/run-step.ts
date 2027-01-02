/** the one next step a granted run takes for each answer that is short of ready, decided from the answer's own type */
import type { HostHoldFinding } from "../review-gate/host-hold-finding.js";
import type { ChecksAwaitCommandResultSchema } from "../review-gate/checks-await.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import type { ErrandMergeNotReadySchema } from "../review-gate/review-resolve-envelope.js";
import type { BaseMergeResult } from "../base/merge.js";
import type { ErrandMergeResult } from "./errand-merge.js";
import type { z } from "zod";
import { shorten } from "../../lib/autonomy/stop-report.js";

/** what stops the run, and what a yes to it lets the session do */
export interface RunFinding { readonly found: string; readonly recommendation: string }

/** what a run does next. an answer that fits none of the others stops for a person */
export type RunStep =
  /** the answer's own command, which the grant covers */
  | { readonly step: "go-on" }
  /** put right what the answer names, inside the concern, and ask again */
  | { readonly step: "correct" }
  /** halt and keep the command. nothing is owed, and the log says why it halted */
  | { readonly step: "halt"; readonly text: string }
  /** do what the answer names once. where the log already holds the same text, it did not help, and the run stops */
  | { readonly step: "once"; readonly text: string; readonly otherwise: RunFinding }
  /** merge the base by hand, which the session stops for before that merge's commit */
  | { readonly step: "merge-by-hand"; readonly text: string }
  /** stop for a person */
  | { readonly step: "break-out" } & RunFinding;

const GO_ON = { step: "go-on" } as const, CORRECT = { step: "correct" } as const;
const breakOut = (found: string, recommendation: string): RunStep => ({ step: "break-out", found, recommendation });
const halt = (text: string): RunStep => ({ step: "halt", text });

type Comparison = NonNullable<ReviewClosure["comparison"]>;
type NotReady = z.infer<typeof ErrandMergeNotReadySchema>;
/** a merge that the merge act says is not ready, as far as its step goes by it */
export type MergeNotReady = Pick<NotReady, "reason" | "detail" | "nextAction"> & { readonly findings?: readonly HostHoldFinding[] | undefined };

/** review still owes something before this act. finishing it is the run's own, apart from a comparison that only other work lets run */
export function stepForClosure({ blockers: [blocker], comparison }: ReviewClosure, headSha: string): RunStep {
  if (blocker === undefined || comparison === undefined) return GO_ON;
  if (comparison.kind === "reconcile-first") return blocker.remedy === comparison.remedy ? stepForComparison(comparison, headSha) : GO_ON;
  if (comparison.kind !== "could-not-run") return GO_ON;
  return blocker.remedy === `${comparison.detail} ${comparison.recovery.remedy}` ? stepForComparison(comparison, headSha) : GO_ON;
}

/** what was reviewed can't be compared with what would now land */
export function stepForComparison(comparison: Extract<Comparison, { kind: "reconcile-first" | "could-not-run" }>, headSha: string): RunStep {
  const { detail } = comparison;
  if (comparison.kind === "reconcile-first") return breakOut(`The base conflicts with the change at ${shorten(headSha)}, so what was reviewed can't be compared with what would land. ${detail}`, BY_HAND);
  const { reason, recovery: { remedy } } = comparison, text = `What was reviewed at ${shorten(headSha)} could not be compared with what would land (${reason}). ${detail} Next: ${remedy}`;
  switch (reason) {
    case "ambiguous-merge-base": return { step: "merge-by-hand", text: remedy };
    case "base-unrelated": return breakOut(text, "Settle which base this branch belongs to, before anything is merged into it.");
    case "merge-tree-write-tree-unsupported": return breakOut(text, "Put a newer Git on this machine, and have the run ask again. On your yes the session says what it would change here first.");
    case "git-failure": case "incomplete-history": case "unverified-endpoints": case "starting-point-lost":
      return { step: "once", text, otherwise: { found: `What was reviewed at ${shorten(headSha)} still can't be compared with what would land (${reason}), after its remedy was tried. ${detail}`,
        recommendation: "Find out what keeps the comparison from running before anything is pushed or merged." } };
  }
}

/** the merge ask's own answer, where its plan or the host keeps the merge back */
export function stepForMergeAct({ reason, detail, nextAction, findings = [] }: MergeNotReady): RunStep {
  switch (reason) {
    // each names the base merge to start. that command makes a clean one and stops at a conflict
    case "base-reconcile-required": case "regenerable-reconcile-required": case "substantive-conflict": return GO_ON;
    // the wait it names says for itself how it ended
    case "checks-pending": return GO_ON;
    case "host-rules-unmet": return nextAction === "await" ? GO_ON : stepForHold(reason, detail, findings);
    case "checks-failed": case "pull-request-draft": case "host-state-unrecognized": case "rebase-unavailable": return stepForHold(reason, detail, findings);
    case "drift-observation-failed": case "host-pending": return halt(`The merge can't be asked for yet. ${detail}`);
    case "host-refused": case "base-unrelated": case "unsafe-reconcile": return breakOut(`The merge can't be asked for. ${detail}`, CLEARS[reason]);
  }
}

/** what `arc errand merge` answered in place of landing the approved head */
export function stepForErrandMerge(result: Exclude<ErrandMergeResult, { state: "merged" }>): RunStep {
  const { detail } = result;
  switch (result.state) {
    case "reconcile-base": case "reconcile-regenerable": return GO_ON;
    // the act is asked for again, at the head, base or method as it is now
    case "invalidated": case "merge-retry": case "review-closure-open": return GO_ON;
    case "conflict": return result.continuation.kind === "remedy" ? GO_ON : breakOut(`The approved merge did not go through. ${detail}`, CLEARS["unsafe-reconcile"]);
    case "awaiting-checks": return result.diagnosticFailures.length > 0 ? CORRECT : halt(`The approved merge waits for its checks. ${detail}`);
    case "host-rules-unmet": return stepForHold(result.reason, detail, result.findings);
    case "host-pending": case "merge-outcome-unknown": return halt(`The approved merge has no answer yet. ${detail}`);
    case "host-refused": return breakOut(`The approved merge was refused. ${detail}`, CLEARS["host-refused"]);
    case "operation-failed":
      // the run's own refusal names the boundary, which puts whatever it is that waits
      if (result.reason === "autonomy-refused") return GO_ON;
      return result.nextAction === "stop" || result.reason === "identity-observation-failed"
      ? breakOut(`The approved merge could not be made. ${detail}`, "Put right what it names, and have the run ask for this merge again.") : halt(`The approved merge could not be made. ${detail}`);
  }
}

/** how a wait for checks ended. a check that failed ends it early, and is the run's to put right */
export function stepForWait(result: z.infer<typeof ChecksAwaitCommandResultSchema>): RunStep {
  switch (result.state) {
    case "failed": return CORRECT;
    case "blocked": return result.reason === "invalid-input" ? CORRECT : halt(`The checks could not be read. ${result.detail}`);
    case "pending": case "unavailable": {
      if (result.diagnosticFailures.length > 0) return CORRECT;
      const running = result.checks.filter(({ state }) => state === "pending").map(({ name }) => name);
      return halt(result.state === "unavailable" ? `The checks on ${shorten(result.headSha)} could not be read. ${result.detail}`
        : `The wait for the checks on ${shorten(result.headSha)} ended with them still running${running.length === 0 ? "" : `: ${running.join(", ")}`}.`);
    }
    case "green": case "settled": case "not-required": case "unreported": case "stale-target": case "target-mismatch": return GO_ON;
  }
}

/** what came of a base merge that the run started. a conflict has its own stop, which names the merge in progress */
export function stepForBaseMerge(result: { readonly state: Exclude<BaseMergeResult["state"], "conflict">; readonly expectedHead: string | null; readonly detail?: string }, hostUnread: boolean): RunStep {
  switch (result.state) {
    case "merged": case "skipped-clean": case "base-moved": case "head-moved": return GO_ON;
    case "head-contained-by-base": return breakOut(`The base already holds all of this change at ${result.expectedHead === null ? "its head" : shorten(result.expectedHead)}, so there is nothing left to merge.`, "Close the Errand without a merge, once you have seen that its change is in the base.");
    case "blocked": return hostUnread ? halt(`The base could not be merged in. ${result.detail ?? ""}`) : CORRECT;
  }
}

/** what review a resolution made by hand owes. one that no reader can make is a person's to accept or to wait for */
export function stepForResolution({ kind, detail = "" }: { readonly kind: "not-required" | "local-read" | "push-for-hosted" | "hosted-request" | "accepted-stop"; readonly detail?: string }, headSha: string): RunStep {
  if (kind !== "accepted-stop") return GO_ON;
  return breakOut(`No review source can make the review that the resolution at ${shorten(headSha)} owes. ${detail}`,
    "Bring a configured reader back, and make the review then. The other way on is a stop of review that you accept, which arc review stop asks you for on its own.");
}

/** what a person is asked for at a base merge made by hand */
export const BY_HAND = "Merge the base by hand here, and commit that merge only as the resolution you approve. The session shows you that resolution with this, and each alternative it set aside.";

const CLEARS = {
  "host-refused": "Clear what the host refuses it for, and then have the run ask for the merge again.",
  "base-unrelated": "Settle which base this branch belongs to, before anything is merged into it.",
  "unsafe-reconcile": "Find out why ARC can't tell that the base goes in safely, before anything is merged into this branch.",
  "host-state-unrecognized": "Look at the pull request on its host, clear what it reports there, and then have the run ask again.",
  "pull-request-draft": "Mark the pull request ready for review, and then have the run ask again.",
  "rebase-unavailable": "Choose another merge method that the base branch allows, or have the branch rewritten so that it can be rebased.",
} as const;

/** the host holds the merge. a failed check is the run's to put right, and whatever else holds it is a person's to clear */
function stepForHold(reason: "host-rules-unmet" | "checks-failed" | "pull-request-draft" | "host-state-unrecognized" | "rebase-unavailable", detail: string,
  findings: readonly HostHoldFinding[]): RunStep {
  if (reason === "checks-failed" || findings.some(({ kind }) => kind === "check-failed")) return CORRECT;
  const found = `The host holds the merge. ${detail}`;
  return breakOut(found, reason === "host-rules-unmet" ? clearHold(findings) : CLEARS[reason]);
}

function clearHold(findings: readonly HostHoldFinding[]): string {
  const clears = findings.flatMap(({ kind }) => kind === "review-required" ? ["get the approving review that the branch asks for"]
    : kind === "changes-requested" ? ["settle the review that asks for changes"] : kind === "threads-open" ? ["resolve the open review threads"] : []);
  const [first = "clear what its rules still ask for", ...others] = clears;
  return `${first.charAt(0).toUpperCase()}${first.slice(1)}${others.map(each => `, and ${each}`).join("")}. Then have the run ask for the merge again.`;
}
