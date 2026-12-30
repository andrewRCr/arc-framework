/** Routine caller judgments for response scenarios whose assertions concern authority or settlement. */
interface FindingInput { findingId: string; disposition?: unknown; sourceVerification?: unknown }

function findingsFrom(value: unknown): FindingInput[] {
  if (typeof value !== "object" || value === null || !("findings" in value) || !Array.isArray(value.findings)) return [];
  return value.findings.filter((finding): finding is FindingInput => typeof finding === "object" && finding !== null
    && "findingId" in finding && typeof finding.findingId === "string");
}

/** Supply explicit advisory inputs while preserving any report or tags the scenario already provides. */
export function withReviewReport(request: unknown): unknown {
  if (typeof request !== "object" || request === null) return request;
  if ("proposal" in request && !("report" in request)) {
    const findings = findingsFrom(request.proposal);
    return { ...request, report: {
      tags: findings.filter(finding => finding.disposition === "fix")
        .map(finding => ({ findingId: finding.findingId, tag: "local-correction" })),
      fails: findings.map(finding => ({ findingId: finding.findingId,
        fails: finding.sourceVerification === "not-supported" ? "none — the source does not support the finding"
          : "Correctness and failure behavior" })),
      triggers: findings.filter(finding => finding.sourceVerification !== "not-supported")
        .map(finding => ({ findingId: finding.findingId, class: "normal-use" })),
      successorRecommendation: "Check approved repairs before considering a successor complete pass.",
      reading: { kind: "baseline", rationale: "Use this look's findings to decide its bounded repairs." },
    } };
  }
  if ("dispositions" in request && !("tags" in request) && !("verifiedFix" in request) && !("settledFixTarget" in request)) {
    const state = request.dispositions;
    const set = typeof state === "object" && state !== null && "dispositionSet" in state ? state.dispositionSet : null;
    return { ...request, tags: findingsFrom(set).filter(finding => finding.disposition === "fix")
      .map(finding => ({ findingId: finding.findingId, tag: "local-correction" })) };
  }
  return request;
}

/** one verified criteria finding with every judgment its report shows, for scenarios about its answer */
export function criteriaFinding(findingId: string, recommendation: string, overrides: Record<string, unknown> = {}) {
  return { findingId, locus: "success criterion 1", verificationRefs: ["source:src/index.ts:7"], title: "The criterion has an uncovered case",
    issue: "Nothing exercises this case.", recommendation, rationale: "No test reaches the case.", openQuestions: [],
    fails: "Success criterion 1", sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix", trigger: "normal-use",
    ...overrides };
}
