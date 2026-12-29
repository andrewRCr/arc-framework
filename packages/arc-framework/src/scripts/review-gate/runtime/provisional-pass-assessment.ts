/** Pure provisional response assessment from immutable results and lane facts. */
import type { z } from "zod";
import type { ProposedDispositionSet } from "../core/disposition-records.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewSeveritySchema } from "../core/review-primitives.js";
import { countVerifiedMaterialFindings, fixesMaterialFinding, projectReviewLaneOffer } from "../core/review-convergence.js";
import { ProvisionalPassAssessmentSchema, type ProvisionalFixConsequence } from "../core/provisional-pass-assessment.js";
import type { NextPassFacts } from "../policy/next-pass-facts.js";
import type { LaterReviewSource } from "../policy/review-source-eligibility.js";
import { projectFixConsequence } from "./fix-consequence.js";
import type { ReviewLaneRejection } from "../lane-read-schema.js";

/** Repository facts used to predict the standard lane's position and possible fix check. */
export interface ProvisionalStandardPassFacts {
  readonly facts: NextPassFacts;
  readonly chainAdequate: boolean;
  readonly delegatedAgentSelectable: boolean;
  readonly completePassSources?: readonly string[];
  readonly earlierMaterialFindings?: ReturnType<typeof countVerifiedMaterialFindings>;
  /** the findings the lane's earlier looks' approved responses rejected */
  readonly earlierRejections?: readonly ReviewLaneRejection[];
  readonly fixReader?: LaterReviewSource;
  /** whether a fix approved here follows publication: a pull request shows the reviewed head, or the design unit is published */
  readonly published?: boolean;
  /** whether the Owner took another complete pass before this look's ask, and it is still owed */
  readonly passHeld?: true;
  readonly standardReviewOff: boolean;
}

/** Both looks a minor-only fix admits, the complete pass first below the ceiling and after the fix check at it. */
function eitherLookText(belowCeiling: boolean, nextPass: string, nextFixCheck: string): string {
  return belowCeiling
    ? `${nextPass}, or a ${nextFixCheck}, where its chain is proven`
    : `a ${nextFixCheck}, where its chain is proven, or another complete pass, which needs a ceiling decision`;
}

function fixConsequenceText(
  consequence: ProvisionalFixConsequence,
  belowCeiling: boolean,
  nextPass: string,
  nextFixCheck: string,
): string {
  switch (consequence.kind) {
    case "no-fix":
    case "accepted-stop":
      return "";
    case "lane-closes":
      return ` Approving a FIX moves the head without another standard complete pass.`;
    case "review-off":
      return " Approving a FIX moves the head. No further review runs at the fixed head because standard review is off.";
    case "next-pass": {
      if (consequence.coverage === "incremental-when-proven") {
        return ` Approving a FIX moves the head, which needs a ${nextFixCheck}, where its chain is proven.`;
      }
      if (consequence.coverage === "complete-or-incremental") {
        return ` Approving a FIX moves the head, which needs ${eitherLookText(belowCeiling, nextPass, nextFixCheck)}.`;
      }
      return ` Approving a FIX moves the head, which needs ${nextPass}.`;
    }
    case "ceiling-decision":
      return ` Approving a FIX moves the head, and another complete pass needs a ceiling decision.`;
    case "decided-at-fixed-head":
      return " Approving a FIX moves the head; review status there decides whether another complete pass is needed.";
  }
}

/** What the fixed head needs next, phrased to follow "After the fix:", or null when no fix moves the head. */
function nextActivityText(
  consequence: ProvisionalFixConsequence,
  belowCeiling: boolean,
  nextPass: string,
  nextFixCheck: string,
): string | null {
  switch (consequence.kind) {
    case "no-fix":
    case "accepted-stop":
      return null;
    case "lane-closes":
      return "no further standard complete pass";
    case "review-off":
      return "no further review because standard review is off";
    case "next-pass":
      if (consequence.coverage === "incremental-when-proven") {
        return `${nextFixCheck}, where its chain is proven`;
      }
      return consequence.coverage === "complete-or-incremental"
        ? eitherLookText(belowCeiling, nextPass, nextFixCheck)
        : nextPass;
    case "ceiling-decision":
      return "another complete pass, which needs a ceiling decision";
    case "decided-at-fixed-head":
      return "review status there decides whether another complete pass is needed";
  }
}

function proposedReviewSignal(proposal: ProposedDispositionSet) {
  const severityRank = { minor: 1, major: 2, critical: 3 } as const;
  let confirmedFindingCount = 0;
  let maxConfirmedSeverity: z.infer<typeof ReviewSeveritySchema> | null = null;
  for (const finding of proposal.dispositionSet.findings) {
    if (finding.sourceVerification !== "verified") continue;
    confirmedFindingCount += 1;
    if (maxConfirmedSeverity === null
      || severityRank[finding.verifiedSeverity] > severityRank[maxConfirmedSeverity]) {
      maxConfirmedSeverity = finding.verifiedSeverity;
    }
  }
  return { ...countVerifiedMaterialFindings(proposal.dispositionSet.findings), confirmedFindingCount, maxConfirmedSeverity,
    materialFix: fixesMaterialFinding(proposal.dispositionSet.findings) };
}

function fixCheckRound(result: ReviewResult, facts: NextPassFacts): number {
  if (result.admission.effectiveCoverage !== "incremental") return 0;
  const round = facts.fixChecksSinceLastComplete.findIndex(look => look.producerId === result.producerId) + 1;
  if (round === 0) throw new Error("The current fix check is missing from the lane's review facts.");
  return round;
}

/** Hosted providers by the name a report gives them; an unlisted provider keeps its source identifier. */
const HOSTED_SOURCE_NAMES: Readonly<Record<string, string>> = { "coderabbit-pr": "CodeRabbit", "codex-pr": "Codex" };

/** The source a code-review report names: the provider when the review is hosted, otherwise the local reviewer. */
function sourceText(result: ReviewResult): string {
  switch (result.kind) {
    case "hosted":
      return `${HOSTED_SOURCE_NAMES[result.sourceIdentity] ?? result.sourceIdentity} (hosted)`;
    case "attested-local":
      return "delegated agent (local)";
  }
}

/**
 * mark a budget at or past the configured limit, where another complete pass needs an override
 */
export function limitNote(pass: number, limit: number): string {
  return pass < limit ? "" : pass === limit ? " (limit reached)" : " (over limit)";
}

function standardPosition(result: ReviewResult, facts: NextPassFacts, ceiling: number): string {
  const budget = `complete passes ${facts.completePasses} of ${ceiling}${limitNote(facts.completePasses, ceiling)}`;
  if (result.admission.effectiveCoverage === "complete") return budget;
  if (result.admission.effectiveCoverage === null) return `unproven coverage, ${budget}`;
  return `fix check, round ${fixCheckRound(result, facts)}, ${budget}`;
}

function laneOffer({ result, standardFacts }: Parameters<typeof projectProvisionalPassAssessment>[0],
  counts: { critical: number; major: number }, hasFix: boolean, atCeiling: boolean) {
  const { completePassSources, fixReader, earlierMaterialFindings, chainAdequate } = standardFacts;
  if (completePassSources === undefined) return undefined;
  return projectReviewLaneOffer({
    critical: counts.critical + (earlierMaterialFindings?.critical ?? 0),
    major: counts.major + (earlierMaterialFindings?.major ?? 0),
    sources: completePassSources, retrigger: result.requirement.retrigger,
    localFixRead: (hasFix && fixReader?.kind === "local")
      || (chainAdequate && result.kind === "attested-local"
        && (result.admission.correctionScope?.requiredFindings.length ?? 0) > 0),
    atCeiling, requiredHostedRead: hasFix && fixReader?.kind === "hosted",
    refusedCompletion: result.kind === "hosted" ? result.refusedCompletion : undefined, passHeld: standardFacts.passHeld,
  });
}

/** Project a proposal against repository-derived standard facts. */
export function projectProvisionalPassAssessment(input: {
  proposal: ProposedDispositionSet;
  lane: "standard";
  result: ReviewResult;
  admittedLogicalPass: number;
  configuredMaxPasses: number;
  standardFacts: ProvisionalStandardPassFacts;
  launched?: boolean;
  hasCriteriaFixes?: boolean;
}): z.infer<typeof ProvisionalPassAssessmentSchema> {
  const proposedSignal = proposedReviewSignal(input.proposal);
  const { critical, major, ...signal } = proposedSignal;
  const { confirmedFindingCount, maxConfirmedSeverity, materialFix } = signal;
  const ceilingPassCount = input.standardFacts.facts.completePasses;
  const capPosition = ceilingPassCount < input.configuredMaxPasses
    ? "below-ceiling" as const
    : ceilingPassCount === input.configuredMaxPasses
      ? "at-ceiling" as const
      : "above-ceiling" as const;
  const fixConsequence = projectFixConsequence({
    proposal: input.proposal,
    result: input.result,
    chainAdequate: input.standardFacts.chainAdequate,
    delegatedAgentSelectable: input.standardFacts.delegatedAgentSelectable,
    standardReviewOff: input.standardFacts.standardReviewOff,
    materialFix,
    belowCeiling: capPosition === "below-ceiling",
    launched: input.launched,
    fixReader: input.standardFacts.fixReader,
  });
  const hasFix = fixConsequence.kind !== "no-fix" || input.hasCriteriaFixes === true;
  const offer = laneOffer(input, { critical, major }, hasFix, capPosition !== "below-ceiling");
  const { fixReader } = input.standardFacts;
  const potentialStopReason = fixConsequence.kind === "ceiling-decision" ? "cap-exhausted" as const : null;
  const severitySymbol = { minor: "🟡", major: "🟠", critical: "🔴" } as const;
  const signalText = maxConfirmedSeverity === null
    ? "No confirmed findings."
    : `${confirmedFindingCount} confirmed finding${confirmedFindingCount === 1 ? "" : "s"}, `
      + `highest ${severitySymbol[maxConfirmedSeverity]} ${maxConfirmedSeverity}.`;
  const nextPass = "another standard complete pass";
  const nextFixCheck = `fix check, round ${fixCheckRound(input.result, input.standardFacts.facts) + 1}`;
  const belowCeiling = capPosition === "below-ceiling";
  const consequenceText = fixConsequenceText(fixConsequence, belowCeiling, nextPass, nextFixCheck);
  const position = standardPosition(input.result, input.standardFacts.facts, input.configuredMaxPasses);
  const reviewText = `Standard code review — ${position}, ${sourceText(input.result)}`;
  const { recurrenceStops } = input.standardFacts.facts;
  return ProvisionalPassAssessmentSchema.parse({
    ...(recurrenceStops?.length ? { recurrenceStops } : {}),
    status: "provisional",
    lane: input.lane,
    admittedLogicalPass: input.admittedLogicalPass,
    ceilingPassCount,
    configuredMaxPasses: input.configuredMaxPasses,
    proposedSignal: signal,
    ...(offer === undefined ? {} : { laneOffer: offer }),
    capPosition,
    fixConsequence,
    ...(hasFix && fixReader !== undefined ? { fixReader } : {}),
    potentialStopReason,
    nextPassAuthority: "none",
    summaryText: `${reviewText}. ${signalText}${consequenceText}`,
    positionText: reviewText,
    nextActivityText: nextActivityText(fixConsequence, belowCeiling, nextPass, nextFixCheck),
  });
}

