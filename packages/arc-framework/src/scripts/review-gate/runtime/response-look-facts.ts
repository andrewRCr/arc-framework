/** read the exact launched facts a response proposal presents */
import { isDesignUnitPublished, responseSingleton } from "./design-unit-publication.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { activeReviewLaunches, listRepositoryReviewLaunches, readReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { readConfirmedLocalResults } from "../../../lib/store/kinds/review/launch/local-confirmation.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import { criteriaPassDispositions, type CriteriaResponseProposal } from "../core/adversarial-record-schema.js";
import type { AcceptedStopOffer } from "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { OfferedReviewStop, ResponseStopPreview } from "../core/review-stop-command-schema.js";
import type { ResponseStopFacts } from "./response-report.js";
import type { ReviewResult } from "../core/review-result.js";
import { olderReviewProducer, usesLaunchedReviewAuthority } from "./accepted-stop-policy.js";
import { listAdversarialPasses, recordApprovedAdversarialPass } from "./adversarial-record-command.js";
import { createReviewCompositionContext, type ReviewCompositionContext } from "./composition-context.js";
import { resolveReviewInvocation, type ReviewInvocationContext, type ReviewInvocationInput } from "./invocation.js";
import type { RespondCommandDependencies } from "./respond-command.js";
import { createRepositoryReviewResultReader } from "../hosts/local/review-result-reader-composition.js";
import { renderRecordedDisclosureLine } from "./evaluator-disclosure-line.js";
import { readReviewClosure } from "./review-closure.js";
import { isCriteriaReadStopped, readAmendmentCriteriaScope } from "./review-launch-amendment.js";
import { readEarlierCodePasses, readReviewCopyInDiff } from "./review-launch-earlier-code.js";
import { bindReviewStopOffer, executeReviewStop, unconfirmedCriteriaForStop } from "./review-stop-command.js";
import { decodeReviewStopOfferReference } from "../core/review-stop-offer-reference.js";

function responseStopReader(input: ReviewInvocationInput & ReviewInvocationContext,
  readLaunch: (result: ReviewResult) => Promise<{ launch?: ReviewLaunch } | undefined>):
RespondCommandDependencies["readProposalStop"] {
  const owner = input.workItem;
  if (!input.store.capabilities.stateOffBranch || owner === undefined) return undefined;
  return async (result, proposal, criteria, stopOfferReference) => {
    const { dispositionSetId, findings } = proposal.dispositionSet;
    const findingIds = findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    const codeFixes: AcceptedStopOffer["fixes"] = findingIds.length === 0 ? [] : [{ kind: "code", findingIds, dispositionSetId }];
    const codeLaunch = findingIds.length === 0 ? undefined : (await readLaunch(result))?.launch;
    const criteriaIds = proposedCriteriaFixIds(criteria);
    const criteriaLaunch = criteriaIds.length === 0 || criteria === undefined ? undefined
      : (await readReviewLaunch(input.store, owner, criteria.launchId))?.value;
    const launches = [codeLaunch, criteriaLaunch].filter(launch => launch !== undefined);
    return readResponseStopOffer({ ...input, owner, repositoryId: result.repositoryId, headSha: result.target.headSha,
      codeFixes, criteriaIds, launches, answeringProducerId: result.producerId, stopOfferReference });
  };
}

/** observe one stop pair and keep proposed criteria terms pending until their record exists */
export async function readResponseStopOffer(input: ReviewInvocationInput & ReviewInvocationContext & {
  owner: NonNullable<ReviewInvocationContext["workItem"]>; repositoryId: string; headSha: string;
  codeFixes: AcceptedStopOffer["fixes"]; criteriaIds: string[]; launches: ReviewLaunch[]; answeringProducerId?: string;
  stopOfferReference?: string;
}): Promise<ResponseStopFacts> {
  const held = await readHeldAdditionalPass(input);
  const basis = held?.value.choice.basis;
  // the reply must recover the stop offer from before it took its own pass
  const heldByReply = basis?.kind === "producer" && basis.producerId === input.answeringProducerId;
  try {
    const envelope = await executeReviewStop({ schemaVersion: 1, action: "offer", terms: {
      fixes: input.codeFixes, withdrawals: [],
      ...(held === undefined || heldByReply ? {} : { heldPass: reviewDecisionKey(held.value) }),
    } }, input);
    if (envelope.state !== "offered") throw new Error("Retry the response to obtain a read-only stop offer.");
    if (envelope.payload.offer.pair.headSha !== input.headSha) {
      return { stopUnavailable: { condition: "The stop was observed at a different head.",
        remedy: { text: "Restore the reviewed head and retry the response." } } };
    }
    // only the tip comes from the reply; the revision must still match the offer rebuilt from live facts
    const carried = input.stopOfferReference === undefined ? undefined
      : decodeReviewStopOfferReference(input.stopOfferReference);
    const bound = carried === undefined ? envelope : bindReviewStopOffer({ ...envelope.payload.offer, baseTipSha: carried.baseTipSha });
    const unconfirmed = unconfirmedCriteriaForStop(input.launches);
    return {
      ...(unconfirmed.length === 0 ? {} : { stopUnconfirmedCriteria: unconfirmed }),
      ...(input.criteriaIds.length === 0 ? { stopOffer: bound }
        : { stopPreview: { offer: bound.payload.offer, criteriaFixFindingIds: input.criteriaIds } }),
    };
  } catch (failure) {
    if (failure instanceof ReviewOwnerSelectionError && failure.code === "invalid-input") {
      return { stopUnavailable: { condition: failure.condition, remedy: failure.remedy } };
    }
    throw failure;
  }
}

/** use the criteria recorder's actual pass number while retaining the offered pair and code terms */
export function bindResponseStopPreview({ offer, criteriaFixFindingIds }: ResponseStopPreview, pass: number): OfferedReviewStop {
  return bindReviewStopOffer({ ...offer, fixes: [...offer.fixes, { kind: "criteria", pass, findingIds: criteriaFixFindingIds }] });
}

/** identify the criteria repairs proposed for release or stop coverage */
export function proposedCriteriaFixIds(criteria: CriteriaResponseProposal | undefined): string[] {
  return (criteria?.findings ?? []).filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
}

/** the launch of a local read whose criteria read is not yet recorded, which the response to its findings answers too */
export async function readCriteriaCompanion(options: ReviewInvocationInput, operationId: string): Promise<string | undefined> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const { publisher, family } = createReviewCompositionContext(input);
  const { readPendingCriteriaLaunch } = responseLaunchReaders(input, family);
  return readPendingCriteriaLaunch?.(await createRepositoryReviewResultReader(publisher, input).readResult(operationId));
}

/** read publication using the same design-unit and pull-request authority as the response ask */
export function responsePublicationReaders(input: ReviewInvocationContext,
  hasPullRequest: (result: ReviewResult) => Promise<boolean>):
Pick<RespondCommandDependencies, "awaitsPublication" | "readPublishedSingleton"> {
  if (!input.store.capabilities.stateOffBranch) return {};
  return {
    awaitsPublication: async result => {
      const owner = responseSingleton(input, result);
      return owner !== undefined && !await isDesignUnitPublished(input, owner);
    },
    readPublishedSingleton: async result => {
      const owner = responseSingleton(input, result);
      return owner !== undefined && (result.kind === "hosted" || await isDesignUnitPublished(input, owner) || await hasPullRequest(result));
    },
  };
}

/** bind proposal evidence to the selected review producer and its launch */
export function responseLaunchReaders(input: ReviewInvocationInput & ReviewInvocationContext,
  family: ReviewCompositionContext["family"]):
Pick<RespondCommandDependencies, "readLaunchConclusion" | "readProposalCriteriaLaunch" | "readPendingCriteriaLaunch" | "readProposalClosure"
  | "readProposalDisclosure" | "readProposalHostedFacts" | "readProposalAmendment" | "recordProposalCriteria" | "readProposalStop"> {
  const owner = input.workItem;
  if (family.mode !== "stored" || owner === undefined) return {};
  const readLaunch = async (result: ReviewResult) => {
    if (result.admission.lineage.kind === "delivery-member") return undefined;
    const authority = await family.ports.responses.read(result.producerId, "producer-result");
    if (authority.status !== "found") return undefined;
    const outcome = authority.outcome.value;
    const requestId = reviewOutcomeLaunchRequestId(outcome);
    const launch = requestId === null ? undefined : activeReviewLaunches(
      await listRepositoryReviewLaunches(input.store, owner, result.repositoryId),
    ).reverse().find(value => value.codeRead?.requestId === requestId);
    return { outcome, launch };
  };
  const readProposalCriteriaLaunch = async (result: ReviewResult): Promise<string | undefined> => {
    const launch = (await readLaunch(result))?.launch;
    return launch !== undefined && "criteriaRead" in launch && launch.criteriaRead !== undefined ? launch.id : undefined;
  };
  return {
    readProposalStop: responseStopReader(input, readLaunch),
    readProposalCriteriaLaunch,
    readPendingCriteriaLaunch: async result => {
      if (result.kind !== "attested-local") return undefined;
      const launchId = await readProposalCriteriaLaunch(result);
      if (launchId === undefined) return undefined;
      const store = input.reads?.live ?? input.store, { repositoryId } = result;
      const passes = await listAdversarialPasses(store, owner, "criteria");
      if (passes.some(({ pass }) => "launchId" in pass && pass.launchId === launchId)) return undefined;
      const launches = await listRepositoryReviewLaunches(store, owner, repositoryId);
      return await isCriteriaReadStopped({ store, owner, repositoryId }, launches, launchId) ? undefined : launchId;
    },
    recordProposalCriteria: async (criteria, { approvedBy, approvedAt }) => (await recordApprovedAdversarialPass({
      schemaVersion: 1, activity: "criteria", workUnit: owner.name, launchId: criteria.launchId,
      ...criteria.record, dispositions: criteriaPassDispositions(criteria), approvedBy, approvedAt,
    }, input)).payload,
    readProposalAmendment: async (result, launchId) => {
      const launch = (await readReviewLaunch(input.store, owner, launchId))?.value;
      if (launch === undefined || !("artifacts" in launch) || launch.repositoryId !== result.repositoryId
        || launch.binding.singleton.headSha !== result.target.headSha || launch.criteriaRead === undefined) return [];
      const amendment = await readAmendmentCriteriaScope(input.store, owner, launch);
      return amendment === undefined ? [] : readEarlierCodePasses(input, input.store, owner, launch, amendment.launches);
    },
    readProposalDisclosure: async result => {
      const receipt = (await readLaunch(result))?.outcome.local?.receipt;
      return receipt === undefined ? null : renderRecordedDisclosureLine(receipt.disclosure);
    },
    readProposalHostedFacts: async result => {
      const producer = await readLaunch(result);
      if (producer === undefined || producer.launch === undefined) return {};
      const completion = producer.outcome.hosted?.sealedResult?.completion;
      const binding = producer.launch.binding;
      const reviewCopyInDiff = binding.kind !== "singleton" ? undefined : completion?.kind === "starting-point"
        ? await readReviewCopyInDiff(input, binding.singleton.workUnit, producer.outcome.target) : "could-not-read";
      return {
        ...(completion?.kind !== "refused-completion" ? {} : { refusedHostedCompletion: completion }),
        ...(reviewCopyInDiff === undefined ? {} : { reviewCopyInDiff }),
      };
    },
    readProposalClosure: async (result, observedHeadSha, readHead) => {
      const { cancelled, codeBar } = await readReviewClosure({ ...input, owner, repositoryId: result.repositoryId,
        observedHeadSha, readHead, readOnly: true, compareForSelection: true });
      // the reply must recover the same offer if its own code approval created the credited bar
      const earlierCodeBar = codeBar?.throughProducerId === result.producerId ? undefined : codeBar;
      if (cancelled === undefined && earlierCodeBar === undefined) return undefined;
      return { ...(cancelled === undefined ? {} : { cancelled }), ...(earlierCodeBar === undefined ? {} : { codeBar: earlierCodeBar }) };
    },
    readLaunchConclusion: async result => {
      const record = await readLaunch(result);
      if (record === undefined) return "unlaunched";
      if (record.launch === undefined) {
        if (await usesLaunchedReviewAuthority(input, result.admission.lineage)) throw olderReviewProducer();
        return "unlaunched";
      }
      if (record.outcome.hosted?.sealedResult !== undefined) return "concluded";
      const confirmed = await readConfirmedLocalResults(createReviewDecisionPort(input.store, owner));
      return confirmed.has(reviewOutcomeKey(record.outcome)) ? "concluded" : "unconfirmed";
    },
  };
}
