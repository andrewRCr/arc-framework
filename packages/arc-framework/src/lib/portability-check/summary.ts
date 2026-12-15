/** render the evidence and verdict for a whole-suite portability run */
import { KNOWN_FAILURES_FILE, type KnownFailureEntry } from "../portability-known-failures.js";
import type { PortabilityResult } from "./rule.js";

type TaskLocation = PortabilityResult["timeLimits"][number]["task"];
type TaskIdentity = Pick<KnownFailureEntry, "platform" | "file" | "kind" | "name">;
type RedItem = PortabilityResult["redItems"][number];

function firstLine(message: string): string {
  return message.split(/[\r\n]/u, 1)[0] ?? "";
}

function identityLabel({ platform, file, kind, name }: TaskIdentity): string {
  const subject = kind === "file" ? kind : `${kind} ${JSON.stringify(name)}`;
  return `${platform} · ${file} · ${subject}`;
}

function taskLabel(task: TaskLocation): string {
  return `${identityLabel(task)} (shard ${task.shard}, attempt ${task.attempt}, task ${task.taskId})`;
}

function section(title: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : ["", `## ${title}`, "", ...lines];
}

function formatTotals(result: PortabilityResult): string[] {
  const recorded = { covered: 0, "time-limit": 0, red: 0 };
  const withoutRecord = { covered: 0, "time-limit": 0, red: 0 };
  for (const item of result.errors) {
    const counts = "synthetic" in item && item.synthetic ? withoutRecord : recorded;
    counts[item.outcome]++;
  }

  const statuses = { matched: 0, passed: 0, unmatched: 0, gone: 0, "no status": 0 };
  for (const { status } of result.entries) statuses[status ?? "no status"]++;
  const entryCounts = Object.entries(statuses).map(([status, count]) => `${count} ${status}`).join(", ");
  const missingErrors = withoutRecord.covered + withoutRecord.red;
  const attempts = Array.from({ length: result.latestAttempt }, (_, index) => index + 1);
  return [
    "",
    "## Totals",
    "",
    `- Recorded errors: ${result.errors.length - missingErrors} (${recorded.covered} covered by an entry, ${recorded["time-limit"]} in time-limit cases, ${recorded.red} red)`,
    `- Time-limit cases: ${result.timeLimits.length}`,
    `- Entries: ${result.entries.length} (${entryCounts})`,
    `- Failed tasks without a recorded error: ${missingErrors} (${withoutRecord.covered} covered by an entry, ${withoutRecord.red} red)`,
    `- Attempts read: ${attempts.join(", ")}`,
    ...Object.entries(result.coverage).map(([os, { recorded, counts }]) =>
      `- ${os}: ${recorded}/${counts.join(" or ") || "?"} shards`),
  ];
}

function errorLines(label: string, message: string, fallback: string): string[] {
  const [first, ...rest] = message.split(/\r\n|[\r\n]/u);
  return [`- ${label} — ${first || fallback}`, ...rest.map(line => `  ${line}`)];
}

function formatUnlisted(item: Extract<RedItem, { reason: "unlisted-error" }>,
  entries: PortabilityResult["entries"]): string[] {
  const { task, error, synthetic } = item;
  const { platform, file, kind, name } = task;
  const fallback = synthetic ? "Failed without a recorded error." : "Error has no first message line.";
  const lines = errorLines(taskLabel(task), error.message, fallback);
  const needsText = kind !== "test" || entries.some(({ entry }) =>
    entry.platform === platform && entry.file === file && entry.kind === kind && entry.name === name);
  if (kind !== "file" && name === "") return [...lines, "  Give the task a name before listing it."];
  const text = firstLine(error.message);
  if (needsText && text === "") {
    const reason = error.message === "" ? "Fix the task failure. No entry covers an empty message."
      : 'Use a stable, non-empty part of the message as "text" when listing this error.';
    return [...lines, `  ${reason}`];
  }
  const entry: KnownFailureEntry = { platform, file, kind, name, cause: "per-file", ...(needsText ? { text } : {}) };
  const instruction = needsText ? 'Trim "text" to the part that stays the same from run to run.' : "";
  return [...lines, `  Add to ${KNOWN_FAILURES_FILE}.`, ...(instruction ? [`  ${instruction}`] : []),
    "", `      ${JSON.stringify(entry)}`];
}

function formatRedItem(item: RedItem, entries: PortabilityResult["entries"]): string[] {
  switch (item.reason) {
    case "input-problem":
      return [`- Fix input evidence: ${item.problem}`];
    case "duplicate-test-name":
      return ["- Rename one of the tasks sharing this listed test name:", ...item.tasks.map(task => `  - ${taskLabel(task)}`)];
    case "run-error": {
      const { platform, shard, attempt } = item.location;
      const label = `${platform} (shard ${shard}, attempt ${attempt}) · run error (${item.source})`;
      return [...errorLines(label, item.error.message, "Error has no first message line."), "  Fix the run error at its source."];
    }
    case "unlisted-error":
      return formatUnlisted(item, entries);
  }
}

function formatEntryStatuses(entries: PortabilityResult["entries"]): string[] {
  const labels = { passed: "Passed", unmatched: "Unmatched", gone: "Gone" };
  return Object.entries(labels).flatMap(([status, label]) => entries
    .filter(item => item.status === status)
    .map(({ entry }) => {
      const text = entry.text === undefined ? "" : ` · text ${JSON.stringify(entry.text)}`;
      return `- ${label} · ${identityLabel(entry)}${text}`;
    }));
}

const pathStart = String.raw`(?:file:\/\/\/?(?:[a-z]:[\\/])?|[a-z]:[\\/]|[\\/]{1,2}|[\p{L}\p{N}_.@~+-]+[\\/])`;
const barePathEnd = String.raw`[^\s"'\x60<>()\u005b\u005d{},;:!?]*(?<!\.)`;
const messageParts = new RegExp(
  String.raw`(["'\x60])(${pathStart}.*?)\1|(?<![\p{L}\p{N}_\\/])(${pathStart}${barePathEnd})|\d+`, "giu",
);
const tempStem = /(?:^|[\\/])(arc-[\w.-]+-)[a-z\d]+(?=[\\/]|$)/iu;

function maskMessage(message: string): string {
  // paths take precedence over digit runs so a masked path keeps its stem as written
  return firstLine(message).replace(messageParts, (_part, quote: string | undefined,
    quotedPath: string | undefined, barePath: string | undefined) => {
    const path = quotedPath ?? barePath;
    if (path === undefined) return "<n>";
    const stem = tempStem.exec(path)?.[1];
    const masked = stem === undefined ? "<path>" : `<path:${stem}>`;
    return quote === undefined ? masked : `${quote}${masked}${quote}`;
  });
}

interface LaterErrorGroup {
  count: number;
  readonly tasks: Map<TaskLocation, number>;
}

function formatLaterErrors(cases: PortabilityResult["timeLimits"]): string[] {
  const groups = new Map<string, LaterErrorGroup>();
  for (const { task, laterErrors } of cases) {
    for (const error of laterErrors) {
      const message = maskMessage(error.message);
      const group = groups.get(message) ?? { count: 0, tasks: new Map<TaskLocation, number>() };
      group.count++;
      group.tasks.set(task, (group.tasks.get(task) ?? 0) + 1);
      groups.set(message, group);
    }
  }
  return [...groups].flatMap(([message, { count, tasks }]) => [
    `- ${count} ${count === 1 ? "error" : "errors"}`, "", `      ${message || "(empty message)"}`, "",
    ...[...tasks].map(([task, occurrences]) =>
      `  - ${taskLabel(task)}${occurrences === 1 ? "" : ` — ${occurrences} errors`}`),
  ]);
}

/** format a whole-suite portability verdict for Markdown and the job log */
export function formatSummary(result: PortabilityResult): string {
  const { id, head, checkoutHead, verdict } = result;
  const lines = [`# Run ${id} at ${head} — ${verdict}`];
  if (checkoutHead !== head) lines.push("", `Replay of run head ${head} from checkout HEAD ${checkoutHead}`);
  const timeLimits = result.timeLimits.map(({ task, firstError }) => `- ${taskLabel(task)} — ${firstLine(firstError.message)}`);
  const red = result.redItems.flatMap(item => formatRedItem(item, result.entries));
  return [
    ...lines,
    ...formatTotals(result),
    ...section("Red items", red),
    ...section("Time-limit cases", timeLimits),
    ...section("Entry statuses", formatEntryStatuses(result.entries)),
    ...section("Errors recorded after a time limit", formatLaterErrors(result.timeLimits)),
  ].join("\n");
}
