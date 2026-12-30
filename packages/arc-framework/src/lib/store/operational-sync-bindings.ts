/** Project native store outcomes without losing failures, partial results, notices, or measured maintenance. */
import type { Store } from "./contract.js";
import type { PullResult, MaintainResult } from "./operational-sync.js";
import type { PullResult as StorePullResult, SyncState } from "./sync.js";
import type { Remedy } from "./refusal.js";
import { HistoryRefSchema } from "./refusal.js";
import { StoreRefusalError } from "./refusal-error.js";
import { comparedPersonalPublication } from "./personal-comparison.js";
import type { UnansweredPersonalHold } from "./personal-report.js";

interface Issue { condition: string; remedy: Remedy }
type ReportedState = Exclude<SyncState, { status: "no-remote" }>;
const projectedPulls = new WeakMap<StorePullResult, PullResult>();

/** Pull through the exact selected store, forwarding only the history names the caller supplied. */
export async function pullSelectedStore(store: Pick<Store, "pull">, refs?: readonly string[],
  onPersonal?: (held: UnansweredPersonalHold) => void): Promise<PullResult> {
  const pulled = await store.pull(refs === undefined && !onPersonal ? undefined : {
    ...(refs === undefined ? {} : { history: refs.map(ref => HistoryRefSchema.parse(ref)) }),
    ...(onPersonal ? { personalQuestion: true } : {}),
  });
  if (pulled.status === "refused" && pulled.refusal.code === "store-moved") throw new StoreRefusalError(pulled.refusal, true);
  if (pulled.status === "refused") return { status: pulled.refusal.code === "unreachable" ? "unreachable" : "incomplete",
    condition: pulled.refusal.condition, remedy: pulled.refusal.remedy };
  const question = onPersonal ? comparedPersonalPublication(pulled.result) : undefined;
  if (question) onPersonal?.(question);
  return projectPull(pulled.result);
}

/** Return measured maintenance, preserving unsupported measurements as null and exposing refusals. */
export async function maintainSelectedStore(store: Store): Promise<MaintainResult> {
  const result = await store.maintain();
  if (result.status === "refused") throw new Error(`${result.refusal.condition} ${result.refusal.remedy.text}`);
  return result.result;
}

/** Project pull outcomes and states; an unfinished move remains advisory beside the pull. */
export function projectPull(result: StorePullResult): PullResult {
  const existing = projectedPulls.get(result);
  if (existing !== undefined) return existing;
  const projected = projectPullResult(result);
  projectedPulls.set(result, projected);
  return projected;
}

function projectPullResult(result: StorePullResult): PullResult {
  const notices = result.pulls.flatMap(pull => pull.notices);
  const advisories = result.states.flatMap(state => state.status === "move-unfinished"
    ? [{ condition: state.condition, remedy: state.remedy }] : []);
  const advised = advisories.length ? { advisories } : {};
  const extra = { ...(notices.length ? { notices } : {}), ...advised };
  const states = result.states.filter((state): state is ReportedState => state.status !== "no-remote" && state.status !== "move-unfinished");
  const failures = result.pulls.filter(pull => pull.status === "failed");
  const [state] = states;
  // A read source still pulls while the state remote waits on its identity or designation question.
  if (failures.length === 0 && states.length === 1 && state !== undefined) {
    if (state.status === "no-identity") return { status: state.status, remedy: state.remedy, ...extra };
    if (state.status === "designation-needed") return { ...state, ...extra };
  }
  const issues = [...states.map(stateIssue), ...failures.map(pull => ({ condition: pull.failure.condition, remedy: pull.failure.remedy }))];
  if (issues.length) {
    const issue = combineIssues(issues);
    const transportOnly = states.length === 0 && result.pulls.length === failures.length
      && failures.every(pull => pull.failure.code === "unreachable") && notices.length === 0;
    return { status: transportOnly ? "unreachable" : "incomplete", ...issue, partial: result, ...advised };
  }
  return { status: settledStatus(result), ...extra };
}

function settledStatus(result: StorePullResult): "pulled" | "noop" | "no-remote" {
  if (result.pulls.some(pull => pull.status === "pulled")) return "pulled";
  // A store with nothing to fetch is current; only a store that reported no remote is unconfigured.
  return result.pulls.length || !result.states.some(state => state.status === "no-remote") ? "noop" : "no-remote";
}

function combineIssues(issues: readonly Issue[]): Issue {
  const [first] = issues;
  if (issues.length === 1 && first !== undefined) return first;
  return { condition: issues.map(issue => issue.condition).join(" "),
    remedy: { text: [...new Set(issues.map(issue => issue.remedy.text))].join(" ") } };
}

function stateIssue(state: ReportedState): Issue {
  switch (state.status) {
    case "no-identity": return { condition: "No store identity is configured.", remedy: state.remedy };
    case "designation-needed": return { condition: `Remote ${state.remote} needs a store designation.`, remedy: state.remedy };
    case "designation-ambiguous": return { condition: `More than one state remote is designated: ${state.remotes.join(", ")}.`, remedy: state.remedy };
    case "moved": return { condition: `State moved from ${state.remote}.`, remedy: state.remedy };
    case "move-incomplete": case "move-unfinished": return { condition: state.condition, remedy: state.remedy };
  }
}
