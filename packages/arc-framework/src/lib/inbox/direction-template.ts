/** the shape of an entry and of an outcome in a direction document, with the fields each takes */
import { ENTRY_FIELD_GRAMMAR, type EntryField } from "../store/kinds/entry-fields.js";
import type { DirectionName } from "./direction-name.js";
import { failure } from "./refusals.js";
import type { EntryTemplateField, RouteTemplate } from "./route-template.js";
import type { InboxOutcome } from "./types.js";

const ENTRY = `### <what is wanted, as a short title>

- _Work:_ \`<design unit>\`, \`<another design unit>\`
- _Why here:_ <why it stands where it does, in a sentence or two about now>
`;
const OUTCOME = `## <what will then be true, as a short title>

- _Why here:_ <why it stands where it does, in a sentence or two about now>
- _By:_ \`<YYYY-MM-DD>\`
- _Done when:_ <what shows that it is reached>
`;

/** print both shapes. a title alone is required, so every other line can be left out.
 * @param list - the document's name
 * @param supplied - whether the request gave anything beside it
 */
export function directionTemplate(list: DirectionName, supplied: boolean): InboxOutcome<RouteTemplate> {
  if (supplied) return failure("invalid-input", `A template request for ${list} takes only --to.`, "Drop every other option and standard input, or drop --template to write the item.");
  return { status: "ok", result: { destination: { list }, template: ENTRY, fields: templateFields("Work", "Why here"),
    outcome: { template: OUTCOME, fields: templateFields("Why here", "By", "Done when") } } };
}

function templateFields(...optional: readonly EntryField[]): EntryTemplateField[] {
  return (["Id", ...optional] as const).map(field => ({ field, use: field === "Id" ? "stamped" : "optional", grammar: ENTRY_FIELD_GRAMMAR[field] }));
}
