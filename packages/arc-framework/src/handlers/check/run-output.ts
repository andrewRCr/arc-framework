/** Human and machine rendering for declared check requests. */
import { checkInvocationLabel } from "../../lib/checks/runner/parent.js";
import type { DeclaredCheckResult, RunDeclaredChecksResult } from "./run.js";
import { checkVerification } from "./report.js";
import { CHECK_REQUEST_SCHEMA_VERSION } from "../../lib/checks/usage.js";
import type { CheckForm, CheckGate } from "../../lib/checks/request.js";

export { CHECK_REQUEST_SCHEMA_VERSION };
type CheckReportRequest = { form: Exclude<CheckForm["kind"], "gate"> | `gate-${CheckGate}`; dryRun: boolean; scoped: boolean };
/** A request exposes either its result or its failure. */
export type DeclaredCheckEnvelope = { schemaVersion: typeof CHECK_REQUEST_SCHEMA_VERSION; request?: CheckReportRequest;
  result: Extract<RunDeclaredChecksResult, { kind: "result" }>["result"] }
  | { schemaVersion: typeof CHECK_REQUEST_SCHEMA_VERSION; error: Extract<RunDeclaredChecksResult, { kind: "error" }>["error"] };

/**
 * Render a request without process side effects. A human report lists each check with something to say and closes on
 * a count of every outcome; the machine envelope keeps every result.
 * @param outcome - Typed orchestration result
 * @param json - Whether to produce the versioned envelope
 * @param reported - Check rows already written to human output
 * @returns A newline-terminated payload
 */
export function renderDeclaredChecks(outcome: RunDeclaredChecksResult, json: boolean,
  reported?: ReadonlySet<DeclaredCheckResult>, request?: CheckReportRequest): string {
  if (json) {
    const envelope: DeclaredCheckEnvelope = outcome.kind === "result"
      ? { schemaVersion: CHECK_REQUEST_SCHEMA_VERSION, ...(request === undefined ? {} : { request }), result: outcome.result }
      : { schemaVersion: CHECK_REQUEST_SCHEMA_VERSION, error: outcome.error };
    return `${JSON.stringify(envelope)}\n`;
  }
  if (outcome.kind === "error") return `error: ${outcome.error.message}\n`;
  const refs = (outcome.result.pushRefs ?? [])
    .map(ref => `${ref.ref}: ${ref.outcome}${ref.reason ? ` (${ref.reason})` : ""}\n`).join("");
  const ignored = refs + (outcome.result.ignoredSkips?.length
    ? `ARC_SKIP ignored unknown checks: ${outcome.result.ignoredSkips.join(", ")}\n` : "");
  const verification = outcome.result.verification ?? checkVerification(outcome.result.status, outcome.result.checks);
  if (outcome.result.status === "none declared") return `${ignored}none declared\n${verification}\n`;
  const { checks, ci } = outcome.result;
  if (checks.length === 0) return `${ignored}${verification}\n`;
  const failureFirst = checks.filter(check => !reported?.has(check) && isListed(check)).sort((a, b) => Number(isNonPassing(b)) - Number(isNonPassing(a)));
  const listed = failureFirst.map(check => `${renderCheck(check, ci === true)}\n`).join("");
  return `${ignored}${listed}${renderRecordWarnings(checks)}${renderCount(checks)}\n`;
}

/** The order a human report's count names outcomes in, those that hold a request back first. */
const COUNT_ORDER = { failed: 0, "couldn't run": 1, "no evidence": 2, skipped: 3, "would run": 4, passed: 5, reused: 6,
  "not selected": 7 } satisfies Record<DeclaredCheckResult["outcome"], number>;

/**
 * Outcomes a human report counts without listing, unless the check has more to say than its outcome. An unselected
 * check is quiet only when nothing changed for it to examine; any other reason names what the request did not cover.
 * A dry run's rows carry a forecast and are always listed, since showing each check is what a dry run is for.
 */
const QUIET_OUTCOMES: ReadonlySet<DeclaredCheckResult["outcome"]> = new Set(["passed", "reused", "not selected"]);
const UNCHANGED_INPUTS = "inputs unchanged";

function isListed(check: DeclaredCheckResult): boolean {
  const quiet = QUIET_OUTCOMES.has(check.outcome) && (check.outcome !== "not selected" || check.reason === UNCHANGED_INPUTS)
    && check.batches === undefined;
  return !quiet || check.notice !== undefined || (check.rewritten?.length ?? 0) > 0 || (check.divergent?.length ?? 0) > 0
    || (check.mergedIn?.length ?? 0) > 0 || hasInvocationDetails(check);
}

function renderCount(checks: readonly DeclaredCheckResult[]): string {
  const counts = new Map<DeclaredCheckResult["outcome"], number>();
  for (const check of checks) counts.set(check.outcome, (counts.get(check.outcome) ?? 0) + 1);
  const named = [...counts].sort(([a], [b]) => COUNT_ORDER[a] - COUNT_ORDER[b]).map(([outcome, count]) => `${count} ${outcome}`);
  return `Checks: ${named.join(", ")}.`;
}

const RECORD_FAULT_TEXT = { "read-only-filesystem": " (read-only filesystem)", "permission-denied": " (permission denied)", other: "" };

function renderRecordWarnings(checks: readonly DeclaredCheckResult[]): string {
  const unrecorded = new Map<string, string[]>();
  for (const check of checks) {
    if (check.record?.status !== "unavailable") continue;
    const { cause, directory } = check.record;
    const location = `${directory === undefined ? "" : ` in ${directory}`}${RECORD_FAULT_TEXT[cause]}`;
    unrecorded.set(location, [...unrecorded.get(location) ?? [], check.id]);
  }
  return [...unrecorded].map(([location, ids]) =>
    `warning: could not record passes${location}; later gates will run ${ids.join(", ")} again\n`).join("");
}

/** Outcomes that hold a request back, and whose output and log explain why. */
function isNonPassing(check: DeclaredCheckResult): boolean {
  return check.outcome === "failed" || check.outcome === "couldn't run" || check.outcome === "no evidence";
}

/** Render a completed nonpassing result with the same diagnostic and retry as the final human report. */
export function renderNonPassingCheck(check: DeclaredCheckResult): string | undefined {
  return isNonPassing(check) ? `${renderCheck(check, false)}\n` : undefined;
}

function renderCheck(check: DeclaredCheckResult, ci: boolean): string {
  const failed = isNonPassing(check);
  const difference = check.divergent?.length ? ` (worktree differs: ${check.divergent.join(", ")})` : "";
  const rewrites = check.rewritten === undefined ? "" : check.rewritten.length > 0
    ? ` (rewrote: ${check.rewritten.join(", ")})` : " (rewrote no files)";
  const cost = renderCost(check);
  const log = check.logPath && failed ? `; log: ${check.logPath}` : "";
  const kind = ci ? "" : ` [${check.kind}]`;
  const notice = check.notice === undefined ? "" : ` (${check.notice})`;
  const heading = `${check.id}: ${check.outcome}${kind}${check.reason === undefined ? "" : ` (${check.reason})`}${notice}${difference}${rewrites}${cost}${log}`;
  const tail = renderOutputTail(check);
  const remedy = check.remedy && (!ci || check.remedyKind === "runner") ? `\nRetry: ${check.remedy}` : "";
  return `${heading}${renderEnvironmentInputs(check)}${tail}${renderInvocationDetails(check)}${renderMergedIn(check)}${remedy}`;
}

function renderEnvironmentInputs(check: DeclaredCheckResult): string {
  const inputs = Object.entries(check.environmentInputs ?? {}).map(([name, kind]) => `${name} (${kind})`);
  return inputs.length === 0 ? "" : `\nEnvironment inputs: ${inputs.join(", ")}`;
}

function renderOutputTail(check: DeclaredCheckResult): string {
  if (!isNonPassing(check)) return "";
  const output = hasInvocationDetails(check) ? check.runnerOutput : check.output;
  return output ? renderOutputText(output, check.logPath) : "";
}

function hasInvocationDetails(check: DeclaredCheckResult): boolean {
  return (check.invocations?.length ?? 0) > 1 || check.invocations?.[0]?.shard !== undefined;
}

function renderInvocationDetails(check: DeclaredCheckResult): string {
  if (!hasInvocationDetails(check)) return "";
  const labels = { success: "passed", failure: "failed", unavailable: "couldn't run", "no-evidence": "no evidence" };
  return (check.invocations ?? []).map(detail => {
    const { outcome } = detail;
    const exit = outcome.exitCode === undefined ? "" : ` (exit ${outcome.exitCode})`;
    const notice = outcome.notice === undefined ? "" : ` (${outcome.notice})`;
    const reason = outcome.kind === "unavailable" ? `: ${outcome.reason}` : "";
    const output = outcome.kind === "success" || !detail.output ? "" : renderOutputText(detail.output, check.logPath);
    return `\n  ${checkInvocationLabel(detail)}: ${labels[outcome.kind]}${exit}${notice}${reason}${output}`;
  }).join("");
}

function renderOutputText(output: string, logPath?: string): string {
  const lines = output.split(/\r?\n/u);
  const selected = lines.slice(-20).join("\n");
  const tail = selected.slice(-8192);
  const removed = selected.slice(0, selected.length - tail.length);
  const partialLine = removed.length > 0 && !removed.endsWith("\n");
  const omitted = Math.max(0, lines.length - 20) + (removed.match(/\n/gu)?.length ?? 0) + Number(partialLine);
  if (omitted === 0) return `\n${tail}`;
  const fullLog = logPath ? `full log: ${logPath}` : "full log unavailable";
  return `\n${tail}\nOutput truncated: ${omitted} earlier ${omitted === 1 ? "line" : "lines"} omitted in whole or part; ${fullLog}`;
}

/** Say how many files the check left unchecked because a merge brought them in unchanged; the result names them. */
function renderMergedIn(check: DeclaredCheckResult): string {
  const count = check.mergedIn?.length ?? 0;
  if (count === 0) return "";
  return `\nNot checked, merged in unchanged: ${count} ${count === 1 ? "file" : "files"}`;
}

function renderCost(check: DeclaredCheckResult): string {
  if (check.costMs !== undefined) return ` (${Math.round(check.costMs)} ms)`;
  return check.lastCostMs === undefined ? "" : ` (last run: ${Math.round(check.lastCostMs)} ms)`;
}
