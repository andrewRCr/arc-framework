/** caller-supplied launch inputs for the hosted request command */
import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../policy/review-source-eligibility.js";
import type { ReviewContinuationSupply } from "../core/review-continuation.js";
import { ReviewLaunchRequestSchema, type ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { HostedRequestActionSchema, type HostedRequestEnvelope } from "../hosted/request.js";

export const HostedRequestInputSchema = HostedRequestActionSchema.safeExtend({
  launch: ReviewLaunchRequestSchema.optional(),
  launchId: z.uuid().optional(),
  ...AutonomyGenerationShape,
}).superRefine((request, context) => {
  if (request.launch === undefined && request.launchId === undefined) return;
  if (request.vehicle?.kind === "delivery-member") {
    context.addIssue({ code: "custom", path: ["launch"], message: "A delivery-member review uses its own admission." });
  }
  if (request.launch !== undefined && request.launchId !== undefined) {
    context.addIssue({ code: "custom", path: ["launchId"], message: "Supply the input for a fresh launch or the ID of the exact launch to resume." });
  }
});

export type HostedLaunchInput = Pick<z.infer<typeof HostedRequestInputSchema>, "launch" | "launchId">;

/** a hosted request as its command takes it on stdin, with any launch it records */
export type HostedRequestCommandInput = HostedRequestEnvelope & HostedLaunchInput;
export const HostedRequestCommandInputSchema: z.ZodType<HostedRequestCommandInput> = HostedRequestInputSchema;

/** the recorded choices and session judgment that a complete hosted request can carry */
export interface HostedRequestJudgment {
  launch?: boolean | ReviewLaunchRequest;
  wholeTarget?: boolean;
  sources?: readonly string[];
  localCodeReaderUnavailable?: true;
}

/** the code-only follow-up, retaining only choices already made */
export function hostedFollowUpLaunch(input: Pick<HostedRequestJudgment, "wholeTarget" | "localCodeReaderUnavailable">):
ReviewLaunchRequest {
  return { schemaVersion: 1, purpose: "follow-up", marks: [],
    ...(input.wholeTarget === true ? { scope: "whole-target" } : {}),
    ...(input.localCodeReaderUnavailable === true ? { localCodeReaderUnavailable: true } : {}) };
}

/** whether a launch of this owner has already permitted a whole-target hosted read */
export async function recordedHostedScope(input: { store?: Store; workItem?: OwnerIdentity }, repositoryId: string): Promise<boolean> {
  if (input.store === undefined || input.workItem === undefined) return false;
  const records = await listLiveReviewLaunches(input.store, input.workItem);
  return records.some(({ value }) => value.repositoryId === repositoryId
    && (value.owedCodeRead !== undefined || value.codeRead?.kind === "hosted"));
}

/** compose the complete request and the reader judgment its printed step needs, if the caller has yet to give it */
export function composeHostedRequest(
  { errandReview, ...request }: Omit<HostedRequestEnvelope, "coverage" | "schemaVersion"> & {
    errandReview?: Extract<NonNullable<HostedRequestEnvelope["vehicle"]>, { kind: "errand" }>["standardReview"];
  },
  judgment: HostedRequestJudgment = {},
): { stdin: HostedRequestCommandInput; supply: ReviewContinuationSupply[] } {
  const { launch, sources, wholeTarget, localCodeReaderUnavailable } = judgment;
  const vehicle = errandReview === undefined ? request.vehicle : { kind: "errand" as const, standardReview: errandReview };
  const base = { ...request, schemaVersion: 1 as const, coverage: "complete" as const,
    ...(vehicle === undefined ? {} : { vehicle }) };
  if (!launch || vehicle?.kind === "delivery-member") return { stdin: base, supply: [] };
  const follows = hostedFollowUpLaunch({ wholeTarget: vehicle?.kind === "errand" || wholeTarget, localCodeReaderUnavailable });
  const carried = launch === true ? follows : { ...follows, ...launch };
  const supply = carried.localCodeReaderUnavailable === undefined
    && sources?.some(source => REVIEW_SOURCE_CAPABILITIES[source]?.nextAction === "local-prepare") === true
    ? [{ path: ["launch", "localCodeReaderUnavailable"],
      detail: "True where the configured local reader cannot run this read. Leave it out where the local reader can run." }]
    : [];
  return { stdin: { ...base, launch: carried }, supply };
}

/** a hosted request whose launch still needs the session's whole-target choice */
export class HostedWholeTargetRequiredError extends ReviewOwnerSelectionError {
  constructor(readonly marksRequired: boolean) {
    super("invalid-input", "The launch does not select the whole target for hosted review.",
      { text: 'To have the pull request\'s reviewer read the whole change, add launch.scope with the value "whole-target", then retry. '
        + "Otherwise recover the local reader, or obtain an Owner-accepted stop." });
  }
}

/** the effective launch and project sources a hosted refusal's printed retry needs */
export class HostedLaunchRepairError extends ReviewOwnerSelectionError {
  constructor(readonly problem: ReviewOwnerSelectionError, readonly launch: ReviewLaunchRequest, readonly sources: readonly string[]) {
    super(problem.code, problem.condition, problem.remedy);
  }
}
