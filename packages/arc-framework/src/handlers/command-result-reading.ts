/**
 * the short reading a review or landing result prints first, with its JSON behind `--json`.
 *
 * one renderer reads only the members every printed result shares: its state, what it means, its next action, the
 * diagnostics it carries, and its continuation as a runnable command line with any carried stdin inlined. A command
 * adds only the facts its own result carries. A result that succeeds prints on stdout; a refusal or a stop prints on
 * stderr. The exit status is the handler's, the same in both modes.
 *
 * @module
 */
import { resultOutputFormat } from "../lib/result-output-scope.js";
import { renderRemedyArgument } from "../scripts/integration/spine-refusal.js";
import { TERMINAL_NEXT_ACTIONS } from "../scripts/review-gate/core/review-continuation.js";

/** one result's reading and the stream it prints on */
export interface CommandResultReading {
  readonly stream: "stdout" | "stderr";
  readonly text: string;
}

/** the lines only one command's own result carries, placed after its state */
export type ReadingFacts = (result: Readonly<Record<string, unknown>>) => readonly string[];

type Member = Readonly<Record<string, unknown>>;

/** a command line a result names: the continuation and remedy shapes share these members */
interface NamedCommand {
  readonly invariant?: string;
  readonly text?: string;
  readonly argv?: readonly string[];
  readonly stdin?: unknown;
  readonly supply?: readonly { readonly path: readonly string[]; readonly detail: string }[];
  readonly reference?: { readonly value: string; readonly lifetime: string };
  readonly awaits?: string;
  readonly choiceCondition?: string;
}

function record(value: unknown): Member | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Member : undefined;
}

/** a member's text on one line: a pretty-printed message reads as one sentence run */
function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.replace(/\s+/gu, " ").trim() : undefined;
}

/** the command line a named command runs, its carried stdin piped in */
export function commandLine(command: Pick<NamedCommand, "argv" | "stdin">): string {
  const argv = (command.argv ?? []).map(renderRemedyArgument).join(" ");
  if (command.stdin === undefined) return argv;
  // the carried JSON is always quoted, so no shell expansion can touch it
  const input = JSON.stringify(command.stdin).replaceAll("'", `'"'"'`);
  return `printf '%s\\n' '${input}' | ${argv}`;
}

/** the command a result names next: its continuation, a refusal continuation's remedy, or its own remedy */
function namedCommand(result: Member): NamedCommand | undefined {
  const continuation = record(result.continuation);
  if (continuation?.kind === "remedy") return record(continuation.remedy);
  if (continuation !== undefined && continuation.kind === undefined) return continuation;
  return record(result.remedy);
}

function launchCriteriaHandoff(result: Member): string | undefined {
  if (result.mode !== "review-launch" || result.state !== "recorded") return undefined;
  const launch = record(record(result.payload)?.launch);
  return record(launch?.criteriaRead) === undefined ? undefined
    : "Hand off the criteria read using the launch details from --json.";
}

function terminalMeaning(nextAction: unknown): string | undefined {
  if (nextAction === "stop") return "Stopped; no command advances it.";
  return typeof nextAction === "string" && TERMINAL_NEXT_ACTIONS.has(nextAction) ? "Nothing is left to run." : undefined;
}

function headLine(result: Member, named: NamedCommand | undefined, nextAction: unknown): string {
  const error = record(result.error);
  if (error !== undefined) return `refused ${String(error.code)}: ${text(error.message) ?? "The command refused."}`;
  const state = text(result.state) ?? text(result.status) ?? "result";
  const explained = record(result.continuation)?.kind === "terminal-explanation";
  const meaning = text(result.detail) ?? text(named?.invariant)
    ?? (named === undefined && !explained ? terminalMeaning(nextAction) : undefined);
  return meaning === undefined ? state : `${state}: ${meaning}`;
}

function diagnosticLines(result: Member, head: string): string[] {
  const diagnostics = Array.isArray(result.diagnostics) ? result.diagnostics : [];
  return diagnostics.flatMap((entry) => {
    const diagnostic = record(entry);
    const message = text(diagnostic?.message);
    return message === undefined || head.includes(message) ? [] : [`${String(diagnostic?.code)}: ${message}`];
  });
}

/** read the correction out of the existing render-verbatim text */
function correctionLine(named: NamedCommand, shown: readonly string[]): string[] {
  const guidance = text(named.text);
  if (guidance === undefined) return [];
  const invariant = text(named.invariant);
  const correction = invariant !== undefined && guidance.startsWith(`${invariant} `)
    ? guidance.slice(invariant.length + 1) : guidance;
  const argv = (named.argv ?? []).map(renderRemedyArgument).join(" ");
  const ending = `: \`${argv.replace(/\s+/gu, " ")}\`.`;
  const at = correction.lastIndexOf(ending);
  const additional = at === -1 ? correction : correction.slice(0, at)
    .replace(/ with the carried stdin request(?:, adding .+)?$/u, "") + correction.slice(at + ending.length - 1);
  const instruction = additional.replace(/\.+$/u, "");
  if (instruction === "" || shown.some(line => line.includes(instruction)) || (argv !== "" && repeatsCommand(instruction, argv))) return [];
  return [`Remedy: ${instruction}${/[!?]$/u.test(instruction) ? "" : "."}`];
}

function repeatsCommand(instruction: string, argv: string): boolean {
  const bare = instruction.replaceAll("`", "");
  return bare === argv || bare === `Run ${argv}`
    || /^(?:Run (?:it|the verb|publication) again|Retry (?:it|the exact request)|Prepare the local read|Record the Owner's acceptance|Request it|Push it)$/iu.test(bare);
}

function commandLines(named: NamedCommand, shown: readonly string[], label = "Run"): string[] {
  const supply = named.supply ?? [];
  const lines = supply.length === 0 ? []
    : [named.awaits === "owner-decision" ? "Waits on the Owner, who decides:" : "Add before running:",
      ...supply.map(({ path, detail }) => `  ${path.join(".")}: ${detail}`)];
  const condition = text(named.choiceCondition);
  const guidance = [...(condition === undefined ? [] : [`Choice: ${condition}`]), ...correctionLine(named, shown)];
  if (named.argv === undefined || named.argv.length === 0) return [...guidance, ...lines];
  return [...guidance, ...lines, `${label}: ${commandLine(named)}`,
    ...(named.reference === undefined ? [] : [`Reference ${named.reference.value}: ${named.reference.lifetime}`])];
}

/** whether a result is a refusal or a stop, which prints on stderr */
function refusedOrStopped(result: Member): boolean {
  return result.error !== undefined || result.remedy !== undefined || record(result.continuation)?.kind !== undefined
    || result.nextAction === "stop";
}

/**
 * read one printed result first as text.
 *
 * @param value - The result exactly as its JSON prints.
 * @param facts - The lines only this command's result carries.
 * @returns The reading and the stream it prints on.
 */
export function readCommandResult(value: unknown, facts?: ReadingFacts): CommandResultReading {
  const result = record(value) ?? {};
  const named = namedCommand(result);
  const handoff = launchCriteriaHandoff(result);
  const nextAction = handoff !== undefined && result.nextAction === "none" ? undefined : result.nextAction;
  const head = headLine(result, named, nextAction);
  const explanation = text(record(result.continuation)?.terminalExplanation);
  const retry = record(result.retry) as NamedCommand | undefined;
  const shown = [
    head,
    ...(facts?.(result) ?? []),
    ...(handoff === undefined ? [] : [handoff]),
    ...diagnosticLines(result, head),
    ...(typeof nextAction === "string" ? [`Next: ${nextAction}`] : []),
  ];
  const lines = [
    ...shown,
    ...(named === undefined ? [] : commandLines(named, shown)),
    // a result that names its re-run apart from its next step runs that re-run once the step is done
    ...(retry?.argv === undefined ? [] : commandLines(retry, shown, retry.choiceCondition === undefined ? "Then run" : "Run")),
    ...(explanation === undefined ? [] : [`Explanation: ${explanation}`]),
  ];
  return { stream: refusedOrStopped(result) ? "stderr" : "stdout", text: lines.join("\n") };
}

/**
 * print one result as the invocation's format asks: its JSON unchanged, or its reading on its own stream.
 *
 * @param output - The one JSON result the handler composed, as it prints with `--json`.
 * @param facts - The lines only this command's result carries.
 */
export function writeCommandResult(output: string, facts?: ReadingFacts): void {
  if (resultOutputFormat() === "json") {
    process.stdout.write(output);
    return;
  }
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    // a handler that printed no JSON result has no reading to give
    process.stdout.write(output);
    return;
  }
  const reading = readCommandResult(value, facts);
  (reading.stream === "stdout" ? process.stdout : process.stderr).write(`${reading.text}\n`);
}
