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

/** Repository facts used to predict the standard lane's position and possible fix check. */
export interface ProvisionalStandardPassFacts {
  readonly facts: NextPassFacts;
  readonly chainAdequate: boolean;
  readonly delegatedAgentSelectable: boolean;
  readonly nextLogicalPass?: number;
  readonly lastCompleteLogicalPass?: number;
  readonly completePassSources?: readonly string[];
  readonly earlierMaterialFindings?: ReturnType<typeof countVerifiedMaterialFindings>;
  readonly fixReader?: LaterReviewSource;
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
 * Mark a pass at or past the configured limit, where another pass needs an override; below it the limit goes unsaid,
 * since the reader configured it.
 */
function limitNote(pass: number, limit: number): string {
  return pass < limit ? "" : pass === limit ? " (limit reached)" : " (over limit)";
}

function standardPosition(result: ReviewResult, facts: NextPassFacts, ceiling: number, pass: number): string {
  const note = limitNote(facts.completePasses, ceiling);
  if (result.admission.effectiveCoverage === "complete") return `pass ${pass}${note}`;
  if (result.admission.effectiveCoverage === null) return `unproven coverage since pass ${pass}${note}`;
  return `fix check, round ${fixCheckRound(result, facts)} since pass ${pass}${note}`;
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
    materialFix,
    belowCeiling: capPosition === "below-ceiling",
    launched: input.launched,
    fixReader: input.standardFacts.fixReader,
  });
  const fixed = fixConsequence.kind !== "no-fix";
  const { completePassSources, fixReader, earlierMaterialFindings, chainAdequate } = input.standardFacts;
  const laneOffer = completePassSources === undefined ? undefined : projectReviewLaneOffer({
    critical: critical + (earlierMaterialFindings?.critical ?? 0),
    major: major + (earlierMaterialFindings?.major ?? 0),
    sources: completePassSources, retrigger: input.result.requirement.retrigger,
    localFixRead: (fixed && fixReader?.kind === "local")
      || (chainAdequate && input.result.kind === "attested-local"
        && (input.result.admission.correctionScope?.requiredFindings.length ?? 0) > 0),
    atCeiling: capPosition !== "below-ceiling",
    requiredHostedRead: fixed && fixReader?.kind === "hosted",
    refusedCompletion: input.result.kind === "hosted" ? input.result.refusedCompletion : undefined,
  });
  const potentialStopReason = fixConsequence.kind === "ceiling-decision" ? "cap-exhausted" as const : null;
  const severitySymbol = { minor: "🟡", major: "🟠", critical: "🔴" } as const;
  const signalText = maxConfirmedSeverity === null
    ? "No confirmed findings."
    : `${confirmedFindingCount} confirmed finding${confirmedFindingCount === 1 ? "" : "s"}, `
      + `highest ${severitySymbol[maxConfirmedSeverity]} ${maxConfirmedSeverity}.`;
  const lastComplete = input.standardFacts.lastCompleteLogicalPass ?? ceilingPassCount;
  const nextPass = `standard complete pass ${input.standardFacts.nextLogicalPass ?? ceilingPassCount + 1}`;
  const nextFixCheck = `fix check, round ${fixCheckRound(input.result, input.standardFacts.facts) + 1} since pass ${lastComplete}`;
  const belowCeiling = capPosition === "below-ceiling";
  const consequenceText = fixConsequenceText(fixConsequence, belowCeiling, nextPass, nextFixCheck);
  const position = standardPosition(input.result, input.standardFacts.facts, input.configuredMaxPasses, lastComplete);
  const reviewText = `Standard code review — ${position}, ${sourceText(input.result)}`;
  return ProvisionalPassAssessmentSchema.parse({
    status: "provisional",
    lane: input.lane,
    admittedLogicalPass: input.admittedLogicalPass,
    ceilingPassCount,
    configuredMaxPasses: input.configuredMaxPasses,
    proposedSignal: signal,
    ...(laneOffer === undefined ? {} : { laneOffer }),
    capPosition,
    fixConsequence,
    potentialStopReason,
    nextPassAuthority: "none",
    summaryText: `${reviewText}. ${signalText}${consequenceText}`,
    positionText: reviewText,
    nextActivityText: nextActivityText(fixConsequence, belowCeiling, nextPass, nextFixCheck),
  });
}

