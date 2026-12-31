/** the options that give an item its place in the project's direction document, declared once for every command that takes them */
import type { Command } from "commander";

/** declare the place options on a command
 * @param command - a command that adds an item to the document or moves one in it
 * @returns the same command. its action reads them with `pickPlaceOptions`.
 */
export function addPlaceOptions(command: Command): Command {
  return command
    .option("--before <id>", "In project-direction, put the item in front of this one")
    .option("--after <id>", "In project-direction, put the item behind this one")
    .option("--under <id>", "In project-direction, put the entry last under this outcome, or at the document's end with none");
}
