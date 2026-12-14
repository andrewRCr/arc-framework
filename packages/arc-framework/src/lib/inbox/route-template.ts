/** A destination section's entry template, with the managed fields its author writes and those arc route stamps. */
import { z } from "zod";
import { ENTRY_CONFIGS, type EntryKind } from "../store/kinds/entry-configs.js";
import { ENTRY_FIELD_GRAMMAR, ENTRY_FIELDS, type EntryField } from "../store/kinds/entry-fields.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { destinationSection } from "./admission.js";
import type { ResolvedEntryList } from "./lists.js";
import { listCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxOutcome } from "./types.js";

/** A managed field the template's destination admits: stamped by arc route, or written by the entry's author. */
export const EntryTemplateFieldSchema = z.strictObject({
  field: z.enum(ENTRY_FIELDS),
  use: z.enum(["stamped", "required", "optional"]),
  grammar: z.string().min(1),
});
/** One templated field and its grammar. */
export type EntryTemplateField = z.infer<typeof EntryTemplateFieldSchema>;

/** The printed template: where it routes, the entry to fill in, and its managed fields. */
export const RouteTemplateSchema = z.strictObject({ destination: RoutingListSchema, template: z.string().min(1), fields: z.array(EntryTemplateFieldSchema) });
/** A template result's body. */
export type RouteTemplate = z.infer<typeof RouteTemplateSchema>;

/** The command line that prints a destination section's template, for a refusal's remedy.
 * @param destination - Resolved destination list.
 * @param section - Its selected section.
 * @returns The exact command.
 */
export function templateCommand(destination: ResolvedEntryList, section: string): string {
  const sectioned = ENTRY_CONFIGS[destination.kind].sections.length > 1;
  return `arc route --template --to ${destination.selector}${sectioned ? ` --section ${JSON.stringify(section)}` : ""}`;
}

/** Print the template for a destination section; a template request takes no entry or source.
 * @param request - Whether an entry or source was supplied, and the requested section.
 * @param destination - Resolved destination list that accepts entries.
 * @returns The template or a refusal.
 */
export function prepareTemplate(request: { supplied: boolean; section?: string }, destination: ResolvedEntryList): InboxOutcome<RouteTemplate> {
  if (request.supplied) return failure("invalid-input", "A template request takes only --to and --section.", "Drop the entry ID, --from, --expected-version and standard input, or drop --template to write the entry.");
  const section = destinationSection(destination, request.section);
  if (section.status === "refused") return section;
  return { status: "ok", result: { destination: listCoordinate(destination, section.result), ...entryTemplate(destination.kind, section.result) } };
}

function entryTemplate(kind: EntryKind, section: string): Omit<RouteTemplate, "destination"> {
  const admitted: readonly string[] = ENTRY_CONFIGS[kind].managedFields;
  const errand = kind === "personal/inbox" && section === "Errand";
  const target = kind === "personal/inbox" && section === "Work Unit";
  const uses: [EntryField, EntryTemplateField["use"]][] = [["Id", "stamped"]];
  if (admitted.includes("Created") && kind !== "work-item/description") uses.push(["Created", "stamped"]);
  if (target) uses.push(["WU_Target", "required"]);
  if (errand) uses.push(["Remind", "optional"]);
  else if (admitted.includes("Shapes")) uses.push(["Shapes", "optional"]);
  const lines = [
    "### `[ ]` **<short imperative title>**",
    "",
    "- _Observation:_ <what surfaced and why it matters>",
    "- _Approach:_ <the likely shape of the fix; optional>",
    "- _Captured during:_ <the work in hand>",
    ...(target ? ["- _WU_Target:_ `<design-unit slug, or TBD>`"] : []),
  ];
  return { template: `${lines.join("\n")}\n`, fields: uses.map(([field, use]) => ({ field, use, grammar: ENTRY_FIELD_GRAMMAR[field] })) };
}
