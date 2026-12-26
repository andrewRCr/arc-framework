/** Read-only facts shared by next-pass offers, lane reads, and response reports. */
import { NextPassFactsSchema, type NextPassFacts } from "./next-pass-facts-schema.js";
export { NextPassFactsSchema, type NextPassFacts } from "./next-pass-facts-schema.js";
import { resolveChangeStats, resolveReviewDifferenceStats } from "../../../lib/change-stats.js";
import type { ReviewDifferenceInput } from "../../../lib/git/review-read-input.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { LaneProgressState, LaneResponsePerformance } from "../core/operation-state-schema.js";
import { currentApprovedDispositionNode, type ApprovedDispositionRecord } from "../core/advisory-records.js";
import type { DispositionReportItem, ProposedDispositionSet } from "../core/disposition-records.js";
import type { LaunchedReviewLook } from "../core/review-pass-allocation.js";
import { projectReviewCauseHistory } from "./review-cause-history.js";
import type { ReviewNextPassContext } from "./review-next-pass-schema.js";


type LaneLook = NextPassFacts["fixChecksSinceLastComplete"][number];

function laneLooks(progress: readonly LaneProgressState[], launched?: readonly LaunchedReviewLook[]): LaneLook[] {
  const looks = progress.filter(owner => owner.lane === "standard").flatMap(owner => owner.attempts.flatMap(attempt => {
    const coverage = attempt.local?.effectiveCoverage ?? attempt.hosted?.effectiveCoverage;
    return !attempt.terminalProducer || coverage == null ? [] : [{ producerId: attempt.attemptId,
      logicalPass: attempt.logicalPass, coverage: coverage === "complete" ? "complete" as const : "fix-check" as const,
      outcome: attempt.outcome }];
  }));
  if (launched === undefined) return looks;
  const byProducer = new Map(looks.map(look => [look.producerId, look]));
  return launched.flatMap(({ producerId, completePassOrdinal }) => {
    const look = byProducer.get(producerId);
    return look === undefined ? [] : [{ ...look, ...(completePassOrdinal === undefined ? {} : { completePassOrdinal }) }];
  });
}

/** critical and major findings, counting the findings the triage gave one cause once */
export function materialCount(findings: readonly (Pick<DispositionReportItem, "findingId" | "sourceVerification" | "verifiedSeverity">
  & { cause?: string })[]): number {
  const counted = new Set<string>();
  for (const finding of findings) {
    if (finding.sourceVerification !== "verified") continue;
    if (finding.verifiedSeverity !== "major" && finding.verifiedSeverity !== "critical") continue;
    counted.add(finding.cause === undefined ? `finding ${finding.findingId}` : `cause ${finding.cause}`);
  }
  return counted.size;
}

function materialTrend(looks: readonly NextPassFacts["fixChecksSinceLastComplete"][number][],
  records: readonly ApprovedDispositionRecord[], proposed?: ProposedDispositionSet): NextPassFacts["materialTrend"][number][] {
  const byProducer = new Map(records.map(record => [record.operationId,
    currentApprovedDispositionNode(record).approvedDisposition.dispositionSet]));
  return looks.flatMap(look => {
    const approved = byProducer.get(look.producerId);
    const count = approved === undefined ? look.outcome === "clean" ? 0 : null : materialCount(approved.findings);
    const history = [{ ...look, materialCount: count, provisional: false }];
    if (proposed?.dispositionSet.producerId === look.producerId) {
      history.push({ ...look, materialCount: materialCount(proposed.dispositionSet.findings), provisional: true });
    }
    return history;
  });
}

function reviewCauseFacts(looks: readonly NextPassFacts["fixChecksSinceLastComplete"][number][],
  records: readonly ApprovedDispositionRecord[], proposed?: ProposedDispositionSet) {
  const byProducer = new Map(records.map(record => [record.operationId, record]));
  const proposedIndex = looks.findIndex(look => look.producerId === proposed?.dispositionSet.producerId);
  const throughProposal = proposedIndex < 0 ? looks : looks.slice(0, proposedIndex + 1);
  return projectReviewCauseHistory(throughProposal.map(({ producerId, coverage }) => {
    const record = byProducer.get(producerId);
    const approved = record === undefined ? undefined : currentApprovedDispositionNode(record).approvedDisposition.dispositionSet;
    const set = proposed?.dispositionSet.producerId === producerId ? proposed.dispositionSet : approved;
    // the answer's own restart belongs to later looks, while predecessor approvals still apply
    const restarts = record?.approvedDispositionLineage.flatMap(({ approvedDisposition: { approval, dispositionSet } }) =>
      approval.restartCause === undefined || dispositionSet.dispositionSetId === proposed?.dispositionSet.dispositionSetId
        ? [] : [approval.restartCause]) ?? [];
    return { producerId, findings: set?.findings ?? [], restarts, completePass: coverage === "complete" };
  }));
}

function leadingPath(locus: string): string {
  return (locus.trim().split(/\s+/u)[0] ?? "").replace(/^`|`$/gu, "").replace(/:\d+(?::\d+)?(?:-\d+)?$/u, "");
}

async function roundSignals(performance: LaneResponsePerformance,
  findings: readonly DispositionReportItem[] | undefined, exec: RawGitExec) {
  if (performance.originatingHeadSha === performance.producedHeadSha) return { outsideCitedLoci: false, addedFiles: false };
  const { affectedPaths, resolveChangeSet } = await import("../../../lib/change-facts.js");
  const changes = await resolveChangeSet(exec, performance.originatingHeadSha, performance.producedHeadSha);
  if (changes.changeSet !== "known") return { outsideCitedLoci: null, addedFiles: null };
  const cited = new Set(findings?.filter(finding => finding.disposition === "fix").map(finding => leadingPath(finding.locus)));
  return { outsideCitedLoci: findings === undefined ? null : affectedPaths(changes.changes).some(path => !cited.has(path)),
    addedFiles: changes.changes.some(change => change.status === "added" || change.status === "copied") };
}

async function fixRounds(progress: readonly LaneProgressState[], records: readonly ApprovedDispositionRecord[],
  exec: RawGitExec, launched?: readonly LaunchedReviewLook[]): Promise<NextPassFacts["fixRounds"][number][]> {
  const byProducer = new Map(records.map(record => [record.operationId, record]));
  const attempts = progress.flatMap(owner => owner.attempts);
  const byAttempt = new Map(attempts.map(attempt => [attempt.attemptId, attempt]));
  const selected = launched === undefined ? attempts : launched.flatMap(({ producerId }) => byAttempt.get(producerId) ?? []);
  const performances = selected.flatMap(attempt => [
    ...(attempt.responsePerformanceHistory ?? []),
    ...(attempt.responsePerformance === undefined ? [] : [attempt.responsePerformance]),
  ]);
  return Promise.all(performances.map(async performance => {
    const findings = byProducer.get(performance.producerId)?.approvedDispositionLineage
      .find(node => node.approvedDisposition.dispositionSet.dispositionSetId === performance.dispositionSetId)
      ?.approvedDisposition.dispositionSet.findings;
    return { producerId: performance.producerId, dispositionSetId: performance.dispositionSetId,
      originatingHeadSha: performance.originatingHeadSha, producedHeadSha: performance.producedHeadSha,
      ...await roundSignals(performance, findings, exec) };
  }));
}

/** Derive observable lane facts without deciding whether another pass should run. */
export async function deriveNextPassFacts(input: {
  /** Owners in inherited lineage order, oldest first; each owner retains its complete attempt history. */
  readonly progress: readonly LaneProgressState[];
  readonly dispositions: readonly ApprovedDispositionRecord[];
  readonly launchedLooks?: readonly LaunchedReviewLook[];
  readonly proposed?: ProposedDispositionSet;
  readonly nextPassContext: ReviewNextPassContext;
  readonly target: Pick<ReviewTarget, "diffBaseSha" | "headSha">;
  readonly ceiling: number;
  readonly exec: RawGitExec;
  readonly reviewDifference?: ReviewDifferenceInput;
}): Promise<NextPassFacts> {
  const progress = input.progress.filter(owner => owner.lane === "standard");
  const looks = laneLooks(progress, input.launchedLooks);
  const lastComplete = looks.reduce((last, look, index) => look.coverage === "complete" ? index : last, -1);
  const scope = input.nextPassContext.incremental?.scope;
  const measured = input.reviewDifference === undefined ? undefined : resolveReviewDifferenceStats(input.exec, input.reviewDifference);
  const [targetSize, fixSize, rounds] = await Promise.all([
    measured ?? resolveChangeStats(input.exec, input.target.diffBaseSha, input.target.headSha),
    scope === undefined ? Promise.resolve(null) : measured ?? resolveChangeStats(input.exec, scope.predecessorHeadSha, scope.headSha),
    fixRounds(progress, input.dispositions, input.exec, input.launchedLooks),
  ]);
  return NextPassFactsSchema.parse({
    fixRounds: rounds, chainProven: scope !== undefined, rangeSize: { target: metricOnly(targetSize), fix: metricOnly(fixSize) },
    completePasses: input.nextPassContext.completePasses,
    ceiling: input.ceiling, fixChecksSinceLastComplete: looks.slice(lastComplete + 1),
    materialTrend: materialTrend(looks, input.dispositions, input.proposed),
    ...reviewCauseFacts(looks, input.dispositions, input.proposed),
    ...("coveragePaths" in targetSize ? { coveragePaths: targetSize.coveragePaths } : {}),
  });
}

function metricOnly<Size extends Awaited<ReturnType<typeof resolveChangeStats>> | null>(size: Size) {
  return size?.kind === "known" ? { kind: size.kind, metrics: size.metrics } : size;
}
