/**
 * what a design unit's landing asks show of its reads, each read from its own record.
 *
 * the author's criteria marks come from the last launch, the criteria read's result from its pass record, and the code
 * pass's result from its confirmed outcome; a code pass that routing placed on the pull request shows as owed there
 *
 * @module
 */
import { z } from "zod";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { createReviewResponsePort } from "../../../lib/store/kinds/review/evidence-root-selection/responses.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { ReviewLaunchMarkSchema } from "../../../lib/store/kinds/review/launch/criteria.js";
import { readConfirmedLocalResults } from "../../../lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import { readStoppedCriteriaReads } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import { EarlierCodePassSchema } from "../core/adversarial-record-schema.js";
import { GitObjectIdSchema } from "../core/gate-contract-v2-schema.js";
import type { ReviewClosure } from "../review-closure-schema.js";
import { listAdversarialPasses } from "./adversarial-record-command.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { readAmendmentCriteriaScope, readFixOnlyCriteriaReads } from "./review-launch-amendment.js";
import { readEarlierCodePasses } from "./review-launch-earlier-code.js";

const SkippedReadSchema = z.strictObject({ state: z.literal("skipped"), reason: z.enum(["review-off", "no-reader", "owner-accepted"]) });
const CriteriaReadStateSchema = z.strictObject({ state: z.enum(["unfinished", "returned", "pending"]), launchId: z.uuid() });
const CodeReadStateSchema = z.strictObject({
  state: z.enum(["unfinished", "pending", "cancelled", "retired", "failed"]), launchId: z.uuid(),
});
const count = z.number().int().nonnegative();

export const LandingReadsSchema = z.strictObject({
  /** the launch whose marks stand */
  launchId: z.uuid(),
  headSha: GitObjectIdSchema,
  marks: z.array(ReviewLaunchMarkSchema),
  /** every criterion is owed a new mark at the landing head */
  criteriaMarksOwed: z.literal(true).optional(),
  /** absent where no launch admitted or skipped that read */
  criteria: z.union([
    z.strictObject({ state: z.literal("recorded"), launchId: z.uuid(), pass: z.number().int().positive(), findings: count }),
    CriteriaReadStateSchema, SkippedReadSchema,
  ]).optional(),
  code: z.union([
    z.strictObject({ state: z.enum(["clean", "findings"]), launchId: z.uuid(), producerId: z.string().min(1),
      sourceId: z.string().min(1), headSha: GitObjectIdSchema, findings: count, earlierDesign: EarlierCodePassSchema.optional() }),
    z.strictObject({ state: z.literal("owed-on-pull-request"), sources: z.array(z.string().min(1)).min(1) }),
    CodeReadStateSchema, SkippedReadSchema,
  ]).optional(),
});
export type LandingReads = z.infer<typeof LandingReadsSchema>;

type SingletonLaunch = Extract<ReviewLaunch, { artifacts: unknown }>;

function skip(launch: ReviewLaunch, read: "criteria" | "code") {
  const reason = launch.skippedReads?.find(entry => entry.read === read)?.reason;
  return reason === undefined ? undefined : { state: "skipped" as const, reason };
}

async function criteriaResult(input: LandingReadInput, launches: readonly SingletonLaunch[]): Promise<LandingReads["criteria"] | undefined> {
  const launch = [...launches].reverse().find(entry => entry.criteriaRead !== undefined || skip(entry, "criteria") !== undefined);
  if (launch === undefined) return undefined;
  const skipped = skip(launch, "criteria");
  if (skipped !== undefined) return skipped;
  const recorded = (await listAdversarialPasses(input.store, input.owner, "criteria"))
    .find(({ pass }) => "launchId" in pass && pass.launchId === launch.id);
  if (recorded !== undefined) {
    return { state: "recorded", launchId: launch.id, pass: recorded.key.number, findings: recorded.pass.dispositions.length };
  }
  const fixOnly = (await readFixOnlyCriteriaReads(input.store, input.owner, launches)).filter(({ id }) => id === launch.id);
  if ((await readStoppedCriteriaReads(input, fixOnly)).has(launch.id)) return { state: "skipped", reason: "owner-accepted" };
  return { state: input.returnedCriteriaLaunch === launch.id ? "returned" : "unfinished", launchId: launch.id };
}

async function codeResult(input: LandingReadInput, launches: readonly SingletonLaunch[]): Promise<LandingReads["code"] | undefined> {
  const owed = input.closure?.owedOnPullRequest;
  if (owed !== undefined) return { state: "owed-on-pull-request", sources: owed.sources };
  const launch = [...launches].reverse().find(entry => entry.codeRead !== undefined || skip(entry, "code") !== undefined);
  if (launch === undefined) return undefined;
  const skipped = skip(launch, "code");
  if (skipped !== undefined || launch.codeRead === undefined) return skipped;
  const launchId = launch.id;
  if (input.closure?.cancelled?.some(look => look.launchId === launchId)) return { state: "cancelled", launchId };
  if (input.closure?.retired.some(look => look.launchId === launchId)) return { state: "retired", launchId };
  const { requestId } = launch.codeRead;
  const { outcomes } = await createReviewResponsePort(input.store, input.owner).list();
  const outcome = outcomes.map(({ value }) => value).find(value => reviewOutcomeLaunchRequestId(value) === requestId);
  if (outcome?.local?.receipt !== undefined) {
    const confirmed = await readConfirmedLocalResults(createReviewDecisionPort(input.store, input.owner));
    if (!confirmed.has(reviewOutcomeKey(outcome))) return { state: "unfinished", launchId };
  }
  if (outcome?.outcome === "stale-target") return { state: "retired", launchId };
  if (outcome === undefined) return { state: "pending", launchId };
  if (outcome.outcome !== "clean" && outcome.outcome !== "findings") return { state: "failed", launchId };
  return { state: outcome.outcome, launchId, producerId: outcome.attemptId, sourceId: outcome.source.sourceId,
    headSha: outcome.target.headSha, findings: outcome.findings.length };
}

async function earlierCodeDesign(input: LandingReadInput, launches: readonly SingletonLaunch[],
  criteria: LandingReads["criteria"], code: LandingReads["code"]) {
  const { checkout, store, owner, headSha } = input;
  if (checkout === undefined || code === undefined || !("producerId" in code) || code.headSha !== headSha) return undefined;
  if (criteria?.state !== "returned" && !(criteria?.state === "recorded" && criteria.findings === 0)) return undefined;
  if (criteria.launchId === code.launchId) return undefined;
  const launch = launches.find(entry => entry.id === criteria.launchId && entry.binding.singleton.headSha === headSha);
  if (launch === undefined) return undefined;
  const amendment = await readAmendmentCriteriaScope(store, owner, launch);
  if (amendment === undefined) return undefined;
  return (await readEarlierCodePasses(checkout, store, owner, launch, amendment.launches))
    .find(pass => pass.launchId === code.launchId && pass.attemptId === code.producerId);
}

interface LandingReadInput {
  store: Store;
  owner: OwnerIdentity;
  repositoryId: string;
  headSha?: string;
  closure?: ReviewClosure;
  checkout?: Pick<ReviewInvocationInput, "cwd" | "exec">;
  /** the launch whose clean criteria result the caller returned to this ask, not yet recorded */
  returnedCriteriaLaunch?: string;
}

/**
 * read what the merge ask shows. the design an earlier review was given is a note beside its result, so a failure to read
 * that note leaves it out and holds no merge.
 */
export function readMergeLandingReads(input: LandingReadInput): Promise<LandingReads | null> {
  return readLandingReads(input).catch(() => readLandingReads({ ...input, checkout: undefined }));
}

/** whether every criterion is owed a new mark at this head */
export async function owesCriteriaMarks(launch: SingletonLaunch, { store, owner, headSha }: Pick<LandingReadInput, "store" | "owner" | "headSha">,
  closure?: Pick<ReviewClosure, "acceptedStop" | "comparison">): Promise<boolean> {
  const stop = closure?.acceptedStop;
  if (launch.criteria.length === 0 || (stop?.kind === "holds" && stop.risk?.criteriaMarks === "accepted-unconfirmed")) return false;
  if (launch.criteriaMarking === "re-mark-required" || launch.criteriaMarking === "re-mark-after-read") return true;
  const markedHead = launch.binding.singleton.headSha;
  if (headSha === undefined || headSha === markedHead) return false;
  if (closure?.comparison?.kind !== "carries") return true;
  if (stop?.kind !== "holds") return false;
  const decision = await createReviewDecisionPort(store, owner).read(stop.decisionKey);
  const choice = decision?.value.choice;
  return choice?.kind !== "accepted-stop" || choice.pair.headSha !== markedHead;
}

/** read the marks and both reads' results a landing ask shows, or null where no launch reached the unit */
export async function readLandingReads(input: LandingReadInput): Promise<LandingReads | null> {
  const all = (await listLiveReviewLaunches(input.store, input.owner)).map(({ value }) => value)
    .filter((launch): launch is SingletonLaunch => launch.repositoryId === input.repositoryId && "artifacts" in launch);
  const superseded = new Set(all.map(launch => launch.supersedes));
  const launches = all.filter(launch => !superseded.has(launch.id));
  const last = launches.at(-1);
  if (last === undefined) return null;
  const [criteria, code] = await Promise.all([criteriaResult(input, launches), codeResult(input, launches)]);
  const earlierDesign = await earlierCodeDesign(input, launches, criteria, code);
  const defersMarks = criteria?.state === "returned" && criteria.launchId === last.id
    && last.criteriaRead?.fixesOf !== undefined && (input.headSha === undefined || input.headSha === last.binding.singleton.headSha);
  return LandingReadsSchema.parse({ launchId: last.id, headSha: last.binding.singleton.headSha,
    marks: last.criteria.map(({ locus, state, evidence, deviation }) => ({ locus, state, evidence, deviation })),
    ...(!defersMarks && await owesCriteriaMarks(last, input, input.closure) ? { criteriaMarksOwed: true } : {}),
    ...(criteria === undefined ? {} : { criteria }),
    ...(code === undefined ? {} : { code: earlierDesign === undefined ? code : { ...code, earlierDesign } }) });
}
