/** the options that write labels, an opening and a decision on an entry, declared once for every command that takes them */
import type { Command } from "commander";

/** declare the entry options on a command
 * @param command - a command that writes an entry
 * @returns the same command. its action reads them with `pickEntryOptions`.
 */
export function addEntryOptions(command: Command): Command {
  return command
    .option("--kind <kind>", "Kind of work to label the entry with: Fix, Improve, Find out or Decide")
    .option("--area <area>", "Part of the project to label the entry with")
    .option("--waits-on <what>", "What the entry waits for, with each name ARC can check in backticks")
    .option("--shapes <what>", "Decision or section the entry shapes")
    .option("--opening <sentence>", "One sentence to put before the entry's text")
    .option("--decided", "Record today as the day a person last answered about the entry");
}
