/** `arc direction confirm`: the day a person stood behind the project's order or their own, for exactly the document that they were
 * shown */
import { z } from "zod";
import { DIRECTION_NAMES, directionCommand, type DirectionDocument } from "../inbox/direction-name.js";
import { refusedRequest, RefusedRequestSchema } from "../inbox/entry-set-result.js";
import { resolveDirection } from "../inbox/lists.js";
import { failure, withProvenance } from "../inbox/refusals.js";
import { InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRefusal } from "../inbox/types.js";
import { SlugSchema } from "../kernel/index.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { fillingListWarnings } from "../store/filling-lists.js";
import { DIRECTION_CONFIG } from "../store/kinds/entry-configs.js";
import { MALFORMED_ENTRY_REMEDY, parseEntryList } from "../store/kinds/entry-list.js";
import { writeOrderConfirmed } from "../store/kinds/order-confirmed.js";
import { observeRecords } from "../store/record-observations.js";
import type { BatchResult } from "../store/write.js";

const head = { schemaVersion: z.literal(1), mode: z.literal("direction-confirm") };
/** the day that now stands on the order with the document's version, or why the order was not confirmed */
export const ConfirmResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...head, state: z.literal("confirmed"), date: z.iso.date(), version: z.string().min(1), warnings: z.array(InboxWarningSchema).optional() }),
  RefusedRequestSchema.extend({ mode: head.mode }),
]);
/** one validated result */
export type ConfirmResult = z.infer<typeof ConfirmResultSchema>;

/** the order that a person confirms, at the version that they were shown */
export interface ConfirmRequest { readonly document: DirectionDocument; readonly expectedVersion: string }

/** write today as the day that the order was confirmed, and change nothing else. it tries once: a document that has changed
 * refuses, because a confirmation is for the order that the person saw.
 * @param given - which document, and its version as `arc direction` showed it
 * @param context - store, identity and clock
 */
export async function confirmDirection(given: ConfirmRequest, context: InboxContext): Promise<ConfirmResult> {
  const written = await writeConfirmation(given, context);
  if (written.status === "refused") return { ...refusedRequest(written.refusal), mode: "direction-confirm" };
  const { date, version, batch } = written.result, warnings = fillingListWarnings(batch);
  return { schemaVersion: 1, mode: "direction-confirm", state: "confirmed", date, version, ...warnings.length === 0 ? {} : { warnings } };
}

/** what now stands: the day, the document's version, and the write, null when the order had that day already */
interface Confirmation { readonly date: string; readonly version: string; readonly batch: BatchResult | null }

async function writeConfirmation({ document, expectedVersion }: ConfirmRequest, context: InboxContext): Promise<InboxOutcome<Confirmation>> {
  if (!SlugSchema.safeParse(context.identity).success) return failure("identity-missing", "Confirming the order requires a valid ARC identity.", "Configure your ARC identity, then retry.");
  const list = await resolveDirection(DIRECTION_NAMES[document], context);
  if (list.status === "refused") return list;
  const { saved, reference, kind } = list.result, parsed = saved === null ? null : parseEntryList(saved.content, kind);
  if (parsed?.success === false) return failure("record-malformed", parsed.error, MALFORMED_ENTRY_REMEDY);
  if (saved === null || parsed?.data.entries.length === 0) return failure("not-found", `${document === "personal" ? "You have" : "The project has"} no order to confirm, because no direction is written yet.`,
    `Add a first item with \`arc route --to ${DIRECTION_NAMES[document]}\`, whose --template prints the shape.`);
  if (saved.version !== expectedVersion) return changedMeanwhile(document);
  const date = localCalendarDate(context.now()), content = writeOrderConfirmed(saved.content, date, DIRECTION_CONFIG);
  if (content === saved.content) return { status: "ok", result: { date, version: saved.version, batch: null } };
  // the store merges a write over an older version, so only an observation makes it refuse one
  const written = await context.store.batch({ writes: [{ action: "put", reference, expected: saved.version, content }], observations: observeRecords([saved]),
    provenance: { verb: "direction-confirm", lifecycleAction: "confirm" } });
  if (written.status === "refused") return written.refusal.code === "version-conflict" ? changedMeanwhile(document, written.refusal) : { status: "refused", refusal: withProvenance(written.refusal) };
  const version = written.result.writes[0]?.version;
  if (version === undefined) throw new Error("The store wrote the direction document and gave no version for it");
  return { status: "ok", result: { date, version, batch: written.result } };
}

/** the version that was found is left out, so that nobody confirms an order at a version that they were not shown */
function changedMeanwhile(document: DirectionDocument, provenance?: InboxRefusal["provenance"]): ReturnType<typeof failure> {
  return failure("changed-document", `${document === "personal" ? "Your own" : "The project's"} order has changed since it was read, so it was not confirmed. Nothing was written.`,
    `Read the order again with \`${directionCommand(document)}\`, then confirm it at the version shown there if it still stands.`, provenance);
}
