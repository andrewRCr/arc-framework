/** the options that set a field of an item in the project's direction document */
import type { Command } from "commander";

/** declare the field options on a command
 * @param command - a command that changes an item of the document
 * @returns the same command. its action reads them with `pickDirectionFields`.
 */
export function addDirectionFieldOptions(command: Command): Command {
  return command
    .option("--work <names>", "In project-direction, the design units that do the entry's work, each in backticks and separated by commas")
    .option("--why <text>", "In project-direction, why the item stands where it does")
    .option("--by <date>", "In project-direction, the day an outcome is wanted by, as YYYY-MM-DD")
    .option("--done-when <text>", "In project-direction, what shows that an outcome is reached");
}
