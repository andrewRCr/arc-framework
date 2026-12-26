/**
 * the reference that carries one fix round, from the approval that releases its fixes to the next look's entry.
 *
 * it locates the approval in the records that already exist: a code fix by its response source and approved
 * disposition set, a criteria fix by its criteria pass and fixed finding IDs. It also carries the Owner's two answers
 * for each fix made after publication, which no record holds until the next launch or the accepted stop writes them, and
 * the judgment the approval was given under that the configured local reader cannot run the fixes' read.
 *
 * @module
 */
import { z } from "zod";
import { OwnerIdentitySchema } from "../../../lib/store/identity.js";
import { CriteriaFixSelectionSchema, ReviewLaunchPostPublicationFixesSchema, type ReviewFixRoundApproval }
  from "../../../lib/store/kinds/review/launch/schema.js";
import type { SpineRemedy } from "../../integration/spine-refusal.js";
import { ReviewCanonicalDigestSchema, ReviewIdentifierSchema } from "./gate-contract-v2-schema.js";
import { StandardReviewResponseSettlementSourceSchema } from "./response-plan-schema.js";
import { ReviewAskReplyError } from "./review-response-ask.js";
import type { ReviewFixAnswer } from "./review-report-inputs.js";

const PREFIX = "arc-review-fix-round:v1:";

/** what ends a fix round's reference */
export const FIX_ROUND_LIFETIME = "It carries this approval's fixes through their verified-fix record to the next look's "
  + "launch, or to the accepted stop given with them. It ends once that launch or stop records the round, or once the "
  + "approved set is superseded or withdrawn.";

/** the caller's judgment, which only it can make, that the configured local reader cannot run the fixes' read */
export const LocalCodeReaderUnavailableSchema = z.literal(true).optional()
  .describe("Set where the configured local reader cannot run the fixes' read, so the read goes to the next source that can.");

export const ReviewFixRoundSchema = z.strictObject({
  repositoryId: ReviewIdentifierSchema,
  owner: OwnerIdentitySchema.refine(owner => owner.type === "work-item" && owner.uid !== undefined,
    "a fix round names an exact work item"),
  code: z.strictObject({ source: StandardReviewResponseSettlementSourceSchema, dispositionSetId: ReviewCanonicalDigestSchema })
    .optional(),
  criteria: CriteriaFixSelectionSchema.optional(),
  answers: ReviewLaunchPostPublicationFixesSchema.optional(),
  localCodeReaderUnavailable: LocalCodeReaderUnavailableSchema,
}).refine(round => round.code !== undefined || round.criteria !== undefined, "a fix round names a code or a criteria fix");
export type ReviewFixRound = z.infer<typeof ReviewFixRoundSchema>;

/** identify the approval independently of the answers it carries */
export function fixRoundApproval(round: ReviewFixRound): ReviewFixRoundApproval {
  const { code, criteria } = round;
  return {
    ...(code === undefined ? {} : { codeDispositionSetId: code.dispositionSetId }),
    ...(criteria === undefined ? {} : { criteria: { pass: criteria.pass, findingIds: [...criteria.findingIds].sort() } }),
  };
}

/** a fix round's reference that cannot be used, with what was seen and the command that recovers */
export class ReviewFixRoundError extends Error {
  readonly code = "invalid-input" as const;
  constructor(message: string, readonly remedy?: SpineRemedy) {
    super(message);
    this.name = "ReviewFixRoundError";
  }
}

/** encode one fix round's coordinates and answers */
export function bindReviewFixRound(round: ReviewFixRound): string {
  return `${PREFIX}${encodeURIComponent(JSON.stringify(ReviewFixRoundSchema.parse(round)))}`;
}

function decode(reference: string): ReviewFixRound | undefined {
  if (!reference.startsWith(PREFIX)) return undefined;
  try {
    const parsed = ReviewFixRoundSchema.safeParse(JSON.parse(decodeURIComponent(reference.slice(PREFIX.length))));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** decode a fix round's reference without trusting the owner or approval it names */
export function parseReviewFixRound(reference: string): ReviewFixRound {
  const round = decode(reference);
  if (round !== undefined) return round;
  throw new ReviewFixRoundError(`The value ${JSON.stringify(reference.slice(0, 48))} is not a fix round reference. `
    + "Supply the fixRound the approving response printed, unchanged.");
}

export const ReviewFixRoundReferenceSchema = z.string().min(1)
  .refine(reference => decode(reference) !== undefined, "not a fix round reference")
  .describe("The fixRound reference an approving response printed.");

/**
 * the reply's answers as the launch and the stop store them, by finding ID alone.
 *
 * a finding fixed by both reads would store one answer for two fixes, so the reply is refused before anything records
 * it, and the remedy keeps each fixed finding with one read.
 */
export function fixRoundAnswers(answers: readonly ReviewFixAnswer[] | undefined): ReviewFixRound["answers"] {
  if (answers === undefined) return undefined;
  const reads = new Map<string, string>();
  for (const { read, findingId } of answers) {
    const other = reads.get(findingId);
    if (other !== undefined && other !== read) {
      throw new ReviewAskReplyError(`Finding ${findingId} is fixed by both the code and the criteria read, and its answers `
        + "are stored by finding alone. Revise one read's disposition for it so one read fixes it, then approve the new revision.");
    }
    reads.set(findingId, read);
  }
  return answers.map(({ findingId, shippedOutcomeChanged, addsDeferral }) =>
    ({ fixId: findingId, shippedOutcomeChanged, addsDeferral }));
}

type Targeted = { readonly target: { readonly headSha: string } };
interface LanePolicyRequest extends Targeted {
  readonly attempts: readonly unknown[];
  readonly scopeSelection?: Targeted;
  readonly ceilingOverride?: Partial<Targeted>;
  readonly additionalPassAuthorization?: Partial<Targeted>;
}

/**
 * the lane's request at a performed fix's head.
 *
 * the attempts belong to the head they read, so the request at the fix's head carries none and keeps the completed
 * pass count; the scope and any extra-pass grant authorize the read the fix owes, so they move with the target.
 */
export function fixHeadEntry<Request extends LanePolicyRequest>(request: Request, headSha: string): Request {
  const target = { ...request.target, headSha };
  const moved = <Judgment extends Partial<Targeted>>(judgment: Judgment | undefined) =>
    judgment?.target === undefined ? judgment : { ...judgment, target };
  const { scopeSelection, ceilingOverride, additionalPassAuthorization } = request;
  return { ...request, target, attempts: [],
    ...(scopeSelection === undefined ? {} : { scopeSelection: moved(scopeSelection) }),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride: moved(ceilingOverride) }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization: moved(additionalPassAuthorization) }) };
}
