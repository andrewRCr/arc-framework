/** check that a command's reading, printed without `--json`, states the same result its JSON printed */
import { expect } from "vitest";
import { commandLine } from "../../src/handlers/command-result-reading.js";

type Result = { exitCode: number; stdout: string; stderr: string };
type Printed = Record<string, unknown> & { state?: unknown; status?: unknown; nextAction?: unknown; error?: unknown;
  continuation?: unknown; remedy?: unknown };

/** the review commands whose result reads first; the rest of `arc review` prints its JSON alone and refuses the flag */
const READING_REVIEW_COMMANDS = ["pre-publication", "resolve", "lane read", "adversarial record", "launch", "hosted", "local",
  "respond", "reduce", "stop", "status", "readiness", "checks await", "change-request"];
const READING_LANDING_COMMANDS = ["integrate checkpoint", "integrate merge", "base merge", "errand merge"];

function names(commands: readonly string[], words: readonly string[]): boolean {
  const path = words.join(" ");
  return commands.some(command => path === command || path.startsWith(`${command} `));
}

/**
 * a command's argv asking for its one JSON result. a review command may come with or without its leading `review`;
 * a command whose result does not read first keeps its argv
 */
export function withResultJson(args: readonly string[]): string[] {
  const readsFirst = names(READING_LANDING_COMMANDS, args)
    || names(READING_REVIEW_COMMANDS, args[0] === "review" ? args.slice(1) : args);
  return readsFirst && !args.includes("--json") ? [...args, "--json"] : [...args];
}

/** drop the projection notices a checkout's slow fan-out prints, which an anchored shell can merge into the output */
export function withoutProjectionNotices(text: string): string {
  return text.split("\n").filter(line => !line.startsWith("projection: ")).join("\n");
}

type Named = { argv?: string[]; stdin?: unknown; reference?: { value: string } };

function named(printed: Printed): Named | undefined {
  const continuation = printed.continuation as (Named & { kind?: string; remedy?: Named }) | undefined;
  if (continuation?.kind === "remedy") return continuation.remedy;
  if (continuation !== undefined && continuation.kind === undefined) return continuation;
  return printed.remedy as Named | undefined;
}

/**
 * the reading of one result: on stdout where it succeeds, on stderr for a refusal or a stop, with the same exit status,
 * its state first, its next action, and the command line its continuation runs
 */
export function expectReading(reading: Result, printed: Printed, exit: number, label: string): string[] {
  const stopped = printed.error !== undefined || printed.remedy !== undefined || printed.nextAction === "stop"
    || (typeof printed.continuation === "object" && printed.continuation !== null && "kind" in printed.continuation);
  expect(reading.exitCode, label).toBe(exit);
  const [shown, other] = stopped ? [reading.stderr, reading.stdout] : [reading.stdout, reading.stderr];
  expect(withoutProjectionNotices(other).trim(), label).not.toMatch(/^\{/mu);
  const lines = withoutProjectionNotices(shown).split("\n").filter(line => line !== "");
  expect(lines.some(line => line.startsWith("{")), `${label}: ${shown}`).toBe(false);
  const state = String(printed.state ?? printed.status ?? "refused");
  expect(lines[0], label).toMatch(new RegExp(`^${state}\\b`, "u"));
  const handsOffCriteria = printed.mode === "review-launch" && printed.nextAction === "none"
    && (printed.payload as { launch?: { criteriaRead?: object } } | undefined)?.launch?.criteriaRead !== undefined;
  if (handsOffCriteria) {
    expect(lines, label).toContain("Hand off the criteria read using the launch details from --json.");
    expect(lines, label).not.toContain("Next: none");
  } else if (typeof printed.nextAction === "string") expect(lines, label).toContain(`Next: ${printed.nextAction}`);
  const command = named(printed);
  if (command?.argv !== undefined) {
    // a rerun mints its own reference, so the command line is compared around it
    const [before, after = ""] = commandLine(command).split(command.reference?.value ?? "\u0000");
    expect(lines.some(line => line.startsWith(`Run: ${before}`) && line.endsWith(after)), `${label}: ${lines.join("\n")}`)
      .toBe(true);
  }
  return lines;
}

/** check for the identity formats used by review commands in a report shown for a decision */
export const reviewReportIdentity = /\b(?:[0-9a-f]{40}|[0-9a-f]{64}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/iu;
