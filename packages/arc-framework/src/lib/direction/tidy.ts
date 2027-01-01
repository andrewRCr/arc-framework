/** `arc direction tidy`: take each delivered entry out of the direction documents, each document by itself */
import { z } from "zod";
import { DIRECTION_NAMES, documentNamed, type DirectionName } from "../inbox/direction-name.js";
import { refusedRequest, RefusedRequestSchema } from "../inbox/entry-set-result.js";
import { failure, withProvenance } from "../inbox/refusals.js";
import { InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxWarning } from "../inbox/types.js";
import { SlugSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { EntryIdSchema } from "../store/identity.js";
import { selectStandingLifecycleEntries } from "../store/lifecycle-standing.js";
import { readLifecycleEntries } from "../store/lifecycle-view.js";
import { RemedySchema } from "../store/refusal.js";
import { decideDelivered, findUnread, judgeDelivery, type UnitListing } from "./delivered.js";
import { changeDirection } from "./own-change.js";

/** the command, which is also what repairs a document that it could not write */
const COMMAND = "arc direction tidy";
/** the documents that it tidies, in this order. each is written by itself, so one that cannot be is left for the next run. */
const DOCUMENTS: readonly DirectionName[] = [DIRECTION_NAMES.project, DIRECTION_NAMES.personal];

const entry = { id: EntryIdSchema, title: z.string() }, document = z.enum(DIRECTION_NAMES);
/** an entry that names work and stays. `not-removed` is one whose work has all shipped and that could not be taken out. */
const LeftSchema = z.strictObject({ ...entry, code: z.enum(["not-shipped", "name-unsettled", "units-unread", "not-removed"]), reason: z.string(), remedy: RemedySchema.optional() });
/** one document's own result, which says nothing about another's */
const TidiedDocumentSchema = z.discriminatedUnion("state", [
  z.strictObject({ document, state: z.literal("tidied"), removed: z.array(z.strictObject({ ...entry, names: z.array(z.string()).min(1) })), left: z.array(LeftSchema) }),
  z.strictObject({ document, state: z.literal("not-updated"), code: z.string(), reason: z.string(), remedy: RemedySchema }),
]);
const head = { schemaVersion: z.literal(1), mode: z.literal("direction-tidy") };
/** what became of each document, or why no document was looked at */
export const TidyResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...head, state: z.literal("settled"), documents: z.array(TidiedDocumentSchema), warnings: z.array(InboxWarningSchema).optional() }),
  RefusedRequestSchema.extend({ mode: head.mode }),
]);
/** one validated result */
export type TidyResult = z.infer<typeof TidyResultSchema>;
type TidiedDocument = z.infer<typeof TidiedDocumentSchema>;

/** take out every entry whose named design units have all shipped, and say why each other entry that names work stays
 * @param context - store, and the identity that each removal records
 */
export async function tidyDirections(context: InboxContext): Promise<TidyResult> {
  const units = SlugSchema.safeParse(context.identity).success ? await listUnits(context.store)
    : failure("identity-missing", "Removing an entry requires a valid ARC identity.", "Configure your ARC identity, then retry.");
  if (units.status === "refused") return { ...refusedRequest(units.refusal), mode: "direction-tidy" };
  const documents: TidiedDocument[] = [], warnings: InboxWarning[] = [];
  for (const name of DOCUMENTS) {
    const tidied = await tidyDocument(name, units.result, context);
    documents.push(tidied.result);
    warnings.push(...tidied.warnings);
  }
  const isDoubted = documents.some(each => each.state === "tidied" && each.left.some(({ code }) => code === "units-unread"));
  if (isDoubted) warnings.unshift(...findUnread(units.result).map(reason => ({ code: "units-unread", reason })));
  return { schemaVersion: 1, mode: "direction-tidy", state: "settled", documents, ...warnings.length === 0 ? {} : { warnings } };
}

/** list the project's design units once for every document */
async function listUnits(store: Pick<Store, "list">): Promise<InboxOutcome<UnitListing>> {
  const read = await readLifecycleEntries(store);
  if (read.status === "refused") return { status: "refused", refusal: withProvenance(read.refusal) };
  const { listing, entries } = read.result;
  if (listing.status === "unreadable") return failure("listing-unreadable", listing.condition, listing.remedy.text);
  return { status: "ok", result: { listing, standing: selectStandingLifecycleEntries(entries, listing.status === "complete" ? listing.diagnostics : []) } };
}

async function tidyDocument(name: DirectionName, units: UnitListing, context: InboxContext): Promise<{ result: TidiedDocument; warnings: readonly InboxWarning[] }> {
  const judge = judgeDelivery(units, documentNamed(name)), outcome = await changeDirection({ document: name, repair: COMMAND, verb: "direction-tidy", decide: items => decideDelivered(items, judge) }, context);
  if (outcome.status === "not-updated") return { result: { document: name, state: "not-updated", code: outcome.code, reason: outcome.reason, remedy: outcome.remedy }, warnings: [] };
  const { result: { delivered, held }, changed, left, warnings } = outcome;
  const stuck = left.map(({ id, reason, remedy }) => ({ id, title: delivered.find(each => each.id === id)?.title ?? "", code: "not-removed" as const, reason, remedy }));
  return { warnings, result: { document: name, state: "tidied", removed: delivered.filter(({ id }) => changed.includes(id)).map(({ names, ...each }) => ({ ...each, names: [...names] })), left: [...stuck, ...held] } };
}

/** whether a result leaves something for a person to repair: a document that was not updated, or an entry that could not go */
export function needsRepair(result: Extract<TidyResult, { state: "settled" }>): boolean {
  return result.documents.some(each => each.state === "not-updated" || each.left.some(({ code }) => code === "not-removed" || code === "units-unread"));
}

/** say what was taken out of a document and what stays in it, one line for each entry */
export function renderTidied({ document: name, removed, left }: Extract<TidiedDocument, { state: "tidied" }>): string {
  const count = (entries: readonly unknown[]): string => `${String(entries.length)} ${entries.length === 1 ? "entry" : "entries"}`;
  return [removed.length === 0 ? `Removed nothing from ${name}.` : `Removed ${count(removed)} from ${name}, whose work has all shipped:`,
    ...removed.map(({ id, title, names }) => `- ${id} ${title}: ${names.map(unit => `\`${unit}\``).join(", ")}`),
    ...left.length === 0 ? [] : [`Left ${count(left)} in place:`],
    ...left.map(({ id, title, reason, remedy }) => `- ${id} ${title}: ${reason}${remedy === undefined ? "" : ` ${remedy.text}`}`)].join("\n");
}
