/**
 * in-flight-errand sweep — an orient-only session-init advisory over the
 * developer's execution-only `chore/<slug>` errand branches.
 *
 * Errands carry no meta and no queue, so their state is derived from the branch
 * + PR: a meta-less `chore/` branch with no PR is in-progress; with an open PR,
 * awaiting-merge; once merged, a merged-cleanup that the branch teardown should
 * follow; and an in-progress errand aged past the threshold is stale (a
 * promote-or-finish nudge). it mirrors the stale-worktree sweep's advisory role
 * — surfaced, never auto-acted-on.
 *
 * pure core: the caller enumerates the errand branches and resolves each one's
 * identity (the record slug) and its PR / merge / age facts (Git + the forge),
 * so this module carries no Git or network coupling. Errand-vs-WU classification
 * is the oracle's job upstream — every fact that reaches here is already an
 * errand.
 *
 * @module
 */

/** derived state of a single in-flight errand branch */
export type InFlightErrandState = "in-progress" | "awaiting-merge" | "merged-cleanup" | "stale";

/** caller-resolved facts for one in-flight errand branch */
export interface InFlightErrandFacts {
  /** the errand's record slug — its identity, resolved from the record (branch-derived for a legacy branch) */
  slug: string;
  /** the errand's branch name */
  branch: string;
  /** whether the branch has an open PR on the forge */
  hasOpenPr: boolean;
  /** whether the branch is merged into the integration base */
  merged: boolean;
  /** whole-day age of the branch's latest commit — the staleness anchor */
  ageDays: number;
}

/** one classified in-flight errand */
export interface ClassifiedInFlightErrandReport {
  /** the errand's record slug */
  slug: string;
  /** the errand's branch name */
  branch: string;
  /** derived state */
  state: InFlightErrandState;
  /** whole-day age of the branch's latest commit */
  ageDays: number;
}

/** an Errand retained without a cleanup classification because merge evidence is incomplete */
export interface EvidenceUnavailableErrandReport {
  slug: string;
  branch: string;
  state: "blocked";
  blockingReason: "evidence-unavailable";
  ageDays: number;
}

/** one classified or evidence-blocked in-flight Errand */
export type InFlightErrandReport = ClassifiedInFlightErrandReport | EvidenceUnavailableErrandReport;

export interface ClassifyInFlightErrandsOptions {
  /** caller-enumerated candidate branches with their resolved facts */
  branches: readonly InFlightErrandFacts[];
  /** age threshold in whole days; an in-progress errand strictly older is stale */
  staleThresholdDays: number;
}

export interface InFlightErrandSweepResult {
  /** the classified in-flight errands (excludes non-errand and meta-backed branches) */
  errands: InFlightErrandReport[];
}

/**
 * classify caller-enumerated errand branches into in-flight errand states.
 *
 * state precedence: merged → `merged-cleanup`; else an open PR →
 * `awaiting-merge`; else aged past the threshold → `stale`; else `in-progress`.
 *
 * @param options - Errand branches with facts (including the record slug), and the staleness threshold
 * @returns the classified in-flight errands
 */
export function classifyInFlightErrands(
  options: ClassifyInFlightErrandsOptions,
): InFlightErrandSweepResult {
  const { branches, staleThresholdDays } = options;

  const errands: InFlightErrandReport[] = [];
  for (const { slug, branch, hasOpenPr, merged, ageDays } of branches) {
    const state: InFlightErrandState = merged
      ? "merged-cleanup"
      : hasOpenPr
        ? "awaiting-merge"
        : ageDays > staleThresholdDays
          ? "stale"
          : "in-progress";

    errands.push({ slug, branch, state, ageDays });
  }
  return { errands };
}
