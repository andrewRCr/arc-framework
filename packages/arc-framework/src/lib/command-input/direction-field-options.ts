/** the options that set a field of an item in a direction document */
import type { Command } from "commander";

/** declare the field options on a command
 * @param command - a command that changes an item of the document
 * @returns the same command. its action reads them with `pickDirectionFields`.
 */
export function addDirectionFieldOptions(command: Command): Command {
  return command
    .option("--work <names>", "In a direction document, the design units that do the entry's work, each in backticks and separated by commas")
    .option("--why <text>", "In a direction document, why the item stands where it does")
    .option("--by <date>", "In a direction document, the day an outcome is wanted by, as YYYY-MM-DD")
    .option("--done-when <text>", "In a direction document, what shows that an outcome is reached");
}
