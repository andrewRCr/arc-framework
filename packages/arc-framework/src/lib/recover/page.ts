/**
 * Plain-text page for `arc recover audit`: the verdict first, then what the session reads and resumes, or why
 * recovery stopped and how to retry. The typed report stays behind `--json`.
 *
 * @module
 */

import { posix } from "node:path";

import { briefRun, REQUIRED_RUN_READ } from "../autonomy/run-summary.js";
import { resolveArcPath } from "../layout/index.js";
import type { LoadSetManifest } from "../load-set/types.js";
import { workflowDocument } from "../load-set/workflow-route.js";
import type { TaskListCursor } from "../task-list/cursor.js";
import { transientWorkflow, type RecoveryLocusFrame } from "./locus-context.js";
import type { RecoverAuditReport } from "./report.js";

const DETAIL_LIMIT = 300;
const DIRTY_PATH_LIMIT = 10;
/** how much of a command's output a harness shows at once */
const PREVIEW_BYTES = 2048;

type LoadSetEntry = LoadSetManifest["entries"][number];
type Recover = NonNullable<RecoverAuditReport["recover"]>;
type TransientSubject = Parameters<typeof transientWorkflow>[0];

const TRANSIENT_LABELS: Readonly<Record<TransientSubject["kind"], string>> = {
  errand: "Errand",
  "partial-errand": "Errand",
  groom: "Grooming set",
  housekeep: "Housekeep sweep",
};

/** Invocation facts the page repeats back to the session. */
export interface RecoverAuditPageOptions {
  /** Adapter-supplied seed path, repeated in the retry command. */
  seedPath?: string | undefined;
  /** List every registered checkout after the page. */
  roster?: boolean;
}

interface Page {
  status: "ready" | "stop";
  lines: string[];
}

/**
 * Render the recovery-audit page a session reads as written. Its first line is the page's outcome: a ready verdict
 * the page cannot turn into a complete read prints as a stop.
 */
export function renderRecoverAuditPage(report: RecoverAuditReport, options: RecoverAuditPageOptions = {}): string {
  const whole = renderPage(report, options), { autonomy } = report;
  // what a run owes has no limit of its own, and the end of a longer page can go unread
  return autonomy === undefined || Buffer.byteLength(whole) <= PREVIEW_BYTES ? whole
    : renderPage({ ...report, autonomy: { ...autonomy, text: briefRun(autonomy) } }, options);
}

function renderPage(report: RecoverAuditReport, options: RecoverAuditPageOptions): string {
  const page = report.verdict.status === "ready"
    ? readyPage(report, options.seedPath)
    : { status: "stop" as const, lines: stopLines(report, options.seedPath) };
  const roster = options.roster === true ? rosterLines(report.recover) : [];
  return `${[`recover-audit: ${page.status}`, ...page.lines, ...roster].join("\n")}\n`;
}

function readyPage(report: RecoverAuditReport, seedPath: string | undefined): Page {
  const recover = report.recover;
  if (recover === null || !recover.recoveryFrame.ok || !recover.loadSet.ok) {
    return { status: "stop", lines: stopLines(report, seedPath, [
      "Stop: the ready report carries no recovery frame or load set to act on.",
    ]) };
  }
  const frame = recover.recoveryFrame.value;
  const entries = recover.loadSet.value.entries;
  const anchor = verifiedTaskAnchor(report);
  const unanchored = anchor === null ? entries.find((entry) => entry.readMode.kind === "partial-strategic") : undefined;
  const { autonomy } = report;
  const lines = [
    `Checkout: ${frame.checkoutPath}. Run every read${frame.kind === "none" ? "" : " and resumed command"} there.`,
    ...(unanchored === undefined ? [`Resume: ${resumeTarget(frame)}, after the reads below.`] : []),
    `Read these files in order, whole unless a part is named. ${autonomy === undefined ? "They" : "With the `arc autonomy show` named below, they"}`
      + " are the complete recovery read: read no harness instruction file, method or design file beyond them.",
    ...entries.map((entry, index) => `${index + 1}. ${entryLine(entry, anchor)}`),
  ];
  if (unanchored !== undefined) {
    return { status: "stop", lines: [...lines,
      `Stop: ${unanchored.path} needs a verified task anchor and the audit has none.`, ...stopFooter(seedPath)] };
  }
  return { status: "ready", lines: [
    ...lines,
    ...missingWorkflowLines(frame, entries),
    ...addedDirtyPathLines(report),
    ...guidanceNotes(recover),
    ...frameLines(frame, recover),
    ...autonomy === undefined ? [] : [autonomy.text, REQUIRED_RUN_READ],
    "Recovered ARC context governs procedure and state; the compacted summary covers only the work in progress."
      + " Context loaded on demand before compaction (methods, design files, nested workflows) is not restored: load"
      + " it at its usual trigger. Recovery runs nothing else (no session-init, sync, pull, commit or push); keep any"
      + " recovery note brief.",
  ] };
}

function entryLine(entry: LoadSetEntry, anchor: TaskListCursor | null): string {
  switch (entry.readMode.kind) {
    case "full":
      return entry.path;
    case "partial-section":
      return `${entry.path}: only the section "${entry.readMode.heading}", with its subsections`;
    case "partial-strategic":
      return anchor === null
        ? `${entry.path}: task-list slices (no verified task anchor)`
        : `${entry.path}: the header, the current phase preamble and task ${anchor.section.id} "${anchor.section.title}"`
          + ` (near line ${anchor.section.lineHint}; current item ${anchor.leaf.id}), sliced as`
          + ` ${procedurePath("methods", "read-load-set.md")} says`;
  }
}

function verifiedTaskAnchor(report: RecoverAuditReport): TaskListCursor | null {
  const comparison = report.verdict.taskCursor;
  return comparison?.match === true && comparison.actual?.status === "found" ? comparison.actual.cursor : null;
}

function missingWorkflowLines(frame: RecoveryLocusFrame, entries: readonly LoadSetEntry[]): string[] {
  if (frame.kind !== "resolved") return [];
  // a lifecycle workflow value names its installed document through the route; every other value is its document's name
  const lifecycle = workflowDocument(frame.workflow, null);
  const document = lifecycle === null ? `${frame.workflow}.md` : posix.basename(lifecycle);
  if (entries.some((entry) => posix.basename(entry.path) === document)) return [];
  return [`The list omits the ${frame.workflow} workflow, a projection defect: read ${document} from`
    + ` ${procedurePath("workflows")} too, and report the omission.`];
}

function addedDirtyPathLines(report: RecoverAuditReport): string[] {
  const added = report.verdict.explainedDrift.flatMap((drift) =>
    drift.kind === "dirty-path-drift" ? drift.detail.addedPaths : []);
  if (added.length === 0) return [];
  const listed = added.length <= DIRTY_PATH_LIMIT
    ? added.join(", ")
    : `${added.slice(0, DIRTY_PATH_LIMIT).join(", ")} and ${added.length - DIRTY_PATH_LIMIT} more (--json lists them)`;
  return [`Dirty since the seed, and possibly missing from the compacted summary: ${listed}. Name them in your`
    + " recovery note and read their changes before resuming."];
}

function guidanceNotes(recover: Recover): string[] {
  const guidance = recover.locusGuidance;
  if (guidance.kind !== "ready") return [`Note: ${guidance.message}`];
  return [guidance.recovery, guidance.pause, ...guidance.diagnostics]
    .flatMap((note) => note === undefined ? [] : [`Note: ${note}`]);
}

function resumeTarget(frame: RecoveryLocusFrame): string {
  if (frame.kind === "none") return "no work is open in this checkout (between work items)";
  if (frame.subject.kind === "work-unit") {
    return `${frame.workflow} for design unit ${frame.subject.key}`
      + (frame.sessionType === null ? "" : ` (${frame.sessionType})`);
  }
  return `${frame.workflow} for ${frame.subject.kind} ${frame.subject.key}`
    + (frame.parentCheckoutPath === null ? "" : `, before its parent design unit at ${frame.parentCheckoutPath}`);
}

// no record says which session opened a transient, so the page lists every open one and the summary picks its own; one
// paused or awaiting merge resumes only by reopening, so a checkout its cleanup left behind is not listed
function noWorkLines(enteringCheckoutPath: string, recover: Recover): string[] {
  const roster = recover.derivedLocusState.ok ? recover.derivedLocusState.value.roster ?? [] : [];
  const elsewhere = roster.flatMap((row) =>
    row.kind === "transient" && row.subject.kind !== "work-unit" && row.checkout.path !== enteringCheckoutPath
      && (row.identity === null || row.identity.state === "open")
      ? [`- ${TRANSIENT_LABELS[row.subject.kind]} ${row.subject.key}, at ${row.checkout.path}:`
        + ` ${transientWorkflow(row.subject).path}`] : []);
  if (elsewhere.length === 0) {
    return ["If the compacted summary claims open Errand or other transient work, stop for direction: durable state"
      + " and the summary disagree."];
  }
  return [
    "Open in other checkouts, by this session or another:",
    ...elsewhere,
    "If the compacted summary names one of these as this session's work, they agree: after the reads above, load the"
      + " workflow on its line and continue in its checkout. If it is an Errand with a reviewer's findings to"
      + ` answer, also load ${procedurePath("methods", "code-review.md")}, only its override when active and the section`
      + ` "Findings round", and ${procedurePath("methods", "review-triage.md")}. Leave the others alone.`,
    "If the summary claims open Errand or other transient work not listed here, stop for direction: durable state and"
      + " the summary disagree.",
  ];
}

function frameLines(frame: RecoveryLocusFrame, recover: Recover): string[] {
  if (frame.kind === "none") return noWorkLines(frame.checkoutPath, recover);
  if (frame.subject.kind !== "work-unit") {
    return [`When ${frame.workflow} leaves or closes, derive the fresh frame with arc status --recover --json and continue`
      + " from it, never by auditing this seed again."];
  }
  return frame.sessionType === "planning"
    ? [`The planning stage comes from the meta and may lag: confirm ${frame.workflow} against the compacted summary,`
      + " and if they disagree or it is unclear, stop for direction."]
    : [];
}

function stopLines(report: RecoverAuditReport, seedPath: string | undefined, extra: readonly string[] = []): string[] {
  const reasons = report.verdict.stopReasons.flatMap((reason) => {
    const detail = compactDetail(reason.detail);
    return [`- ${reason.kind}: ${reason.message}`, ...(detail === null ? [] : [`  detail: ${detail}`])];
  });
  const guidance = report.recover?.locusGuidance;
  const locus = guidance?.kind === "unavailable" ? [`Locus: ${guidance.message}`] : [];
  return [...reasons, ...extra, ...locus, ...stopFooter(seedPath)];
}

function stopFooter(seedPath: string | undefined): string[] {
  const retry = seedPath === undefined ? "arc recover audit" : `arc recover audit --seed-path ${quoteArgument(seedPath)}`;
  return [
    "Recovery stopped: keep any recovery marker in place and resume no project work.",
    `Each stop's remedy: ${procedurePath("workflows", "arc/session-lifecycle/session-recover.md")}. Retry: ${retry}`,
  ];
}

function compactDetail(detail: unknown): string | null {
  if (detail === undefined) return null;
  // JSON.stringify returns undefined for a function or symbol, which its declared type omits.
  const text = JSON.stringify(detail) as string | undefined;
  if (text === undefined || text === "{}") return null;
  return text.length <= DETAIL_LIMIT ? text : `${text.slice(0, DETAIL_LIMIT)}… (whole in --json)`;
}

function rosterLines(recover: RecoverAuditReport["recover"]): string[] {
  const state = recover?.derivedLocusState;
  if (state === undefined) return ["Registered checkouts: unavailable (no recovery state)"];
  if (!state.ok) return [`Registered checkouts: unavailable (${state.error.message})`];
  const rows = state.value.roster ?? [];
  return [
    `Registered checkouts (${rows.length}):`,
    ...rows.map((row) =>
      `- ${row.kind}${row.subject === null ? "" : ` ${row.subject.kind}:${row.subject.key}`} ${row.checkout.path}`),
  ];
}

function procedurePath(family: "methods" | "workflows", relative?: string): string {
  const root = resolveArcPath({ kind: "procedure-root", family });
  return relative === undefined ? root : posix.join(root, relative);
}

function quoteArgument(value: string): string {
  return process.platform === "win32" ? `"${value}"` : `'${value.replaceAll("'", "'\\''")}'`;
}
