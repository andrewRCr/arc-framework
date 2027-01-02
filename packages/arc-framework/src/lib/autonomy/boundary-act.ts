/** the act that a boundary is asked for, read from the one result review gives once that act is ready. nothing here asks the host */
import type { z } from "zod";
import { ErrandMergeRequestSchema } from "../../scripts/integration/errand-merge.js";
import { withoutGeneration, withoutPrintedGeneration } from "../../scripts/review-gate/core/run-fields.js";
import { mergeMethodResolveArgv } from "../../scripts/review-gate/merge-method.js";
import { ReviewResolveCommandEnvelopeSchema } from "../../scripts/review-gate/review-resolve-envelope.js";
import type { AutonomyStop } from "../store/kinds/autonomy-log/index.js";
import type { Remedy } from "../store/refusal.js";
import type { AutonomyBoundaryRequest } from "./boundary-request.js";

type ReadyResult = Extract<z.infer<typeof ReviewResolveCommandEnvelopeSchema>, { state: "act-ready" }>;
type ReadyPush = Extract<ReadyResult, { errandAct: "push" }>;
type ReadyMergeResult = Extract<ReadyResult, { errandAct: "merge" }>;

/** a command as its result printed it, with the JSON that goes to its stdin */
export interface ActCommand { readonly argv: readonly string[]; readonly stdin?: unknown }
/** one exact merge, in the form its stop holds */
export type MergeRequest = Extract<AutonomyStop, { kind: "merge" }>["request"];

/** why a result names no act this boundary can take, with the command that gives one */
export interface ResultRefusal {
  readonly outcome: "refused";
  readonly reason: "result-needed" | "result-for-another-head" | "result-for-another-errand" | "merge-method-needed" | "result-differs" | "review-open" | "review-unread";
  readonly condition: string;
  readonly remedy: Remedy;
}

/** a publication that is ready at this head */
export interface ReadyPublication { readonly outcome: "ready"; readonly repository: string; readonly command: ActCommand }

/** what review and the host said of a merge, as its result has it */
export interface MergeAccount {
  /** the base branch's head as review last saw it */
  readonly baseTip: string;
  readonly verdict: ReadyMergeResult["verdict"];
  readonly note: string | null;
  /** what the review rests on. an accepted risk comes first, since it is never a clean result */
  readonly review: { readonly by: "accepted-risk" | "off" | "settled" } | { readonly by: "pass"; readonly head: string };
}
/** a merge that is ready at this head, whole with its method */
export interface ReadyMerge { readonly outcome: "ready"; readonly request: MergeRequest; readonly command: ActCommand; readonly account: MergeAccount }

/** the command that gives the result a boundary takes */
export const RESOLVE: string[] = ["arc", "review", "resolve", "-", "--json"];
type Act = ReadyResult["errandAct"];

function refuseResult(act: Act, reason: ResultRefusal["reason"], condition: string): ResultRefusal {
  return { outcome: "refused", reason, condition, remedy: { argv: RESOLVE,
    text: `Send the review request with "errandAct": "${act}" to arc review resolve. Once it answers act-ready, give that whole result here as \`result\`.` } };
}

/** take a result that is ready for the act, at the head the checkout is at */
function readReady(given: AutonomyBoundaryRequest["result"], act: Act, head: string): ReadyResult | ResultRefusal {
  // a result printed in a run has the generation beside what its own schema knows
  const parsed = ReviewResolveCommandEnvelopeSchema.safeParse(given === undefined ? given : withoutPrintedGeneration(given)), name = act === "push" ? "publication" : "merge";
  if (!parsed.success || parsed.data.state !== "act-ready" || parsed.data.errandAct !== act) {
    return refuseResult(act, "result-needed", `This boundary takes the act-ready result of the ${name}, and ${given === undefined ? "none" : "another one"} came with the call.`);
  }
  return parsed.data.headSha === head ? parsed.data
    : refuseResult(act, "result-for-another-head", `The result is for the head ${parsed.data.headSha}, and this checkout is at ${head}.`);
}

/** the command as its result printed it, without the generation that result read, since the run can have another by now */
function commandOf({ continuation: { argv, stdin } }: ReadyResult): ActCommand { return { argv, ...stdin === undefined ? {} : { stdin: withoutGeneration(stdin) } }; }

/** read the publication that review found ready, or say which command gives one */
export function readReadyPublication(given: AutonomyBoundaryRequest["result"], head: string): ReadyPublication | ResultRefusal {
  const ready = readReady(given, "push", head);
  if ("outcome" in ready) return ready;
  const repository = repositoryOf(ready as ReadyPush);
  return repository === null ? refuseResult("push", "result-needed", "The result names no repository to publish to.") : { outcome: "ready", repository, command: commandOf(ready) };
}

/** the repository that review's own request names, which the command takes on its stdin */
function repositoryOf({ continuation: { stdin } }: ReadyPush): string | null {
  const target = typeof stdin === "object" && stdin !== null && !Array.isArray(stdin) ? stdin.target : undefined;
  const repository = typeof target === "object" && target !== null && !Array.isArray(target) ? target.repository : undefined;
  return typeof repository === "string" ? repository : null;
}

/** read the merge that review found ready, or say which command gives one or completes it */
export function readReadyMerge(given: AutonomyBoundaryRequest["result"], { head, claimId }: { readonly head: string; readonly claimId: string }): ReadyMerge | ResultRefusal {
  const ready = readReady(given, "merge", head);
  if ("outcome" in ready) return ready;
  const result = ready as ReadyMergeResult, parsed = ErrandMergeRequestSchema.safeParse(withoutGeneration(result.continuation.stdin));
  if (!parsed.success) return refuseMethod(result);
  const { identity, approvedTarget: { repository, pullRequest, baseRef, headSha }, mergeMethod: { method } } = parsed.data;
  if (identity.claimId !== claimId) return refuseResult("merge", "result-for-another-errand", `The result is for the Errand ${identity.slug} under another claim than this checkout's.`);
  return { outcome: "ready", request: { repository, pullRequest, base: baseRef, head: headSha, method }, command: commandOf(result),
    account: { baseTip: result.baseTipSha, verdict: result.verdict, note: result.note ?? null, review: reviewOf(result) } };
}

function refuseMethod({ continuation: { stdin } }: ReadyMergeResult): ResultRefusal {
  const draft = ErrandMergeRequestSchema.shape.approvedTarget.safeParse((stdin as { approvedTarget?: unknown } | undefined)?.approvedTarget);
  if (!draft.success) return refuseResult("merge", "result-needed", "The result holds no merge request that this version of ARC can read.");
  return { outcome: "refused", reason: "merge-method-needed", condition: "The merge request has no merge method that its command would take, and an approval covers the method too.",
    remedy: { text: "Resolve the method, then set the result's continuation.stdin.mergeMethod to the method and policyFingerprint it returns, and ask again.", argv: [...mergeMethodResolveArgv("non-delivery", draft.data.baseRef)] } };
}

function reviewOf({ closure, reviewTerms: { sources } }: ReadyMergeResult): MergeAccount["review"] {
  if (closure.acceptedStop?.kind === "holds") return { by: "accepted-risk" };
  if (closure.creditedLook !== undefined) return { by: "pass", head: closure.creditedLook.headSha };
  return { by: sources.length === 0 ? "off" : "settled" };
}
