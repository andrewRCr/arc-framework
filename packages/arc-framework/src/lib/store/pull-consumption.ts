/** One consumer policy over a pull: stop only for the state remote, and surface every notice it raised. */
import { pullResultNotices, type PullResult } from "./operational-sync.js";
import type { PullInput, PullNotice, PullOutcome } from "./sync.js";
import type { Remedy } from "./refusal.js";
import type { Store } from "./contract.js";
import { pullSelectedStore } from "./operational-sync-bindings.js";

const writtenPulls = new WeakSet<PullResult>();

/** record that the consumer has written this pull's notices */
export function markPullNoticesWritten(pull: PullResult): void {
  writtenPulls.add(pull);
}

/** check whether a consumer already wrote this pull's notices */
export function pullNoticesWritten(pull: PullResult): boolean {
  return writtenPulls.has(pull);
}

/** Proceed with the rendered notices to surface, or stop for the state remote's stated reason, surfacing them first. */
export type PullConsumption = ({ kind: "proceed"; notices: string[] } | { kind: "stop"; reason: string; notices: string[] })
  & { /** Exact notice a consumer suppresses when it presents the question itself. */ designationNotice?: string };

/**
 * Decide a synchronized pull for a consumer that reads the state it merged. A failed read source never stops one,
 * since a read source is never merged; it is reported beside the pull's notices and advisories instead. A stopping pull
 * still carries the notices of merges it applied before it stopped, and the next pull will not raise them again.
 */
export function consumePull(result: PullResult): PullConsumption {
  const designation = pullDesignation(result);
  const designationNotice = designation && renderExplained([`Remote ${designation.remote} needs a store designation.`], designation.remedy);
  const question = designationNotice === undefined ? {} : { designationNotice };
  const surfaced = [...pullResultNotices(result).map(renderPullNotice),
    ...(result.advisories ?? []).map(advisory => renderExplained([advisory.condition], advisory.remedy)),
    ...designationNotice === undefined ? [] : [designationNotice]];
  if (result.status !== "unreachable" && result.status !== "incomplete") return { ...question, kind: "proceed", notices: surfaced };
  const partial = result.partial;
  const failures = partial?.pulls.filter(pull => pull.status === "failed") ?? [];
  const stopping = partial === undefined || failures.some(pull => pull.role !== "read")
    || partial.states.some(state => !["no-remote", "move-unfinished", "designation-needed", "no-identity"].includes(state.status));
  if (stopping) return { ...question, kind: "stop", reason: `${result.condition} ${result.remedy.text}`, notices: [...readFailures(failures), ...surfaced] };
  return { ...question, kind: "proceed", notices: [...readFailures(failures), ...surfaced] };
}

/** A remote whose state role awaits an explicit choice, and the command that makes it. */
export interface PullDesignation { remote: string; choices: readonly string[]; remedy: Remedy }

/** Find a designation question a pull raised, whether it stands alone or beside a failed read source. */
export function pullDesignation(result: PullResult): PullDesignation | undefined {
  if (result.status === "designation-needed") return result;
  const partial = "partial" in result ? result.partial : undefined;
  return partial?.states.find(state => state.status === "designation-needed");
}

/** Render every notice a push or pull's outcomes raised, with each failed read source beside them. */
export function pullOutcomeNotices(pulls: readonly PullOutcome[]): string[] {
  return [...readFailures(pulls.filter(pull => pull.status === "failed")),
    ...uniquePullNotices(pulls.flatMap(pull => pull.notices)).map(renderPullNotice)];
}

/** keep one of each repeated notice, in order */
export function uniquePullNotices(notices: readonly PullNotice[]): PullNotice[] {
  return [...new Map(notices.map(notice => [JSON.stringify(notice), notice])).values()];
}

/**
 * Pull a refusal's history refs for one retry of the refused operation, writing every notice the pull raised. Only a
 * failed state or candidate outcome, or an unanswered designation, keeps the original refusal; a failed read source
 * leaves that history in place.
 */
export async function pullHistoryForRetry(store: Pick<Store, "pull">, history: NonNullable<PullInput["history"]>,
  write?: (line: string) => void): Promise<boolean> {
  const pulled = await pullSelectedStore(store, history);
  const consumed = consumePull(pulled);
  writePullNotices(consumed.notices, write);
  markPullNoticesWritten(pulled);
  return consumed.kind === "proceed" && consumed.designationNotice === undefined;
}

/** Write rendered notices where an invocation reports diagnostics when its result carries no warning field. */
export function writePullNotices(notices: readonly string[], write: (line: string) => void = line => process.stderr.write(`${line}\n`)): void {
  for (const notice of notices) write(notice);
}

/** Render one pull notice with its retained conflicts and repair. */
export function renderPullNotice(notice: PullNotice): string {
  const parts = [notice.condition];
  if (notice.kind === "ended-with-conflicts") parts.push(
    `Ended item ${notice.item.name} retains conflicts: ${notice.conflicts.map(reference => JSON.stringify(reference)).join(", ")}.`,
    "The ordinary conflict view does not list these retained conflicts.");
  return renderExplained(parts, notice.remedy);
}

/** Render a condition and its remedy, adding the remedy's command when its text does not already name it. */
export function renderExplained(parts: readonly string[], remedy: Remedy): string {
  const rendered = [...parts, remedy.text], unquoted = (text: string): string => text.replaceAll(/['"]/gu, "");
  if (remedy.argv && !unquoted(remedy.text).includes(unquoted(remedy.argv.join(" ")))) rendered.push(remedy.argv.join(" "));
  return rendered.join(" ");
}

function readFailures(pulls: readonly PullOutcome[]): string[] {
  return pulls.flatMap(pull => pull.status === "failed" && pull.role === "read"
    ? [renderExplained([`Read source ${pull.remote} was not pulled: ${pull.failure.condition}`], pull.failure.remedy)] : []);
}
