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

function terminalMeaning(nextAction: unknown): string | undefined {
  if (nextAction === "stop") return "Stopped; no command advances it.";
  return typeof nextAction === "string" && TERMINAL_NEXT_ACTIONS.has(nextAction) ? "Nothing is left to run." : undefined;
}

function headLine(result: Member, named: NamedCommand | undefined): string {
  const error = record(result.error);
  if (error !== undefined) return `refused ${String(error.code)}: ${text(error.message) ?? "The command refused."}`;
  const state = text(result.state) ?? text(result.status) ?? "result";
  const explained = record(result.continuation)?.kind === "terminal-explanation";
  const meaning = text(result.detail) ?? text(named?.invariant)
    ?? (named === undefined && !explained ? terminalMeaning(result.nextAction) : undefined);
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

function commandLines(named: NamedCommand): string[] {
  const supply = named.supply ?? [];
  const lines = supply.length === 0 ? []
    : [named.awaits === "owner-decision" ? "Waits on the Owner, who decides:" : "Add before running:",
      ...supply.map(({ path, detail }) => `  ${path.join(".")}: ${detail}`)];
  // a remedy that names no command keeps its guidance as the step to take
  if (named.argv === undefined || named.argv.length === 0) return [...lines, ...(named.text === undefined ? [] : [`Remedy: ${named.text}`])];
  return [...lines, `Run: ${commandLine(named)}`,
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
  const head = headLine(result, named);
  const explanation = text(record(result.continuation)?.terminalExplanation);
  const retry = record(result.retry) as NamedCommand | undefined;
  const lines = [
    head,
    ...(facts?.(result) ?? []),
    ...diagnosticLines(result, head),
    ...(typeof result.nextAction === "string" ? [`Next: ${result.nextAction}`] : []),
    ...(named === undefined ? [] : commandLines(named)),
    // a result that names its re-run apart from its next step runs that re-run once the step is done
    ...(retry?.argv === undefined ? [] : [`Then run: ${commandLine(retry)}`]),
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
