/** Production entry parsers registered without changing their interim backend homes. */
import { parseRoutingReceipt } from "./routing-receipt.js";
import { defineKindRegistration } from "../registry.js";
import { ENTRY_CONFIGS, type EntryListKind } from "./entry-configs.js";
import { parseEntryList } from "./entry-list.js";
import { orderConfirmationProblem } from "./order-confirmed.js";

/** every production entry grammar */
export const ENTRY_REGISTRATIONS = (Object.keys(ENTRY_CONFIGS) as EntryListKind[]).map((kind) => defineKindRegistration({ kind, parser: (content) => parseForWrite(content, kind) }));

/** parse a document as its writes must have it. a value that the confirmation line does not take is refused here alone, since a
 * document that holds one still reads, as an order that nobody confirmed. */
function parseForWrite(content: string, kind: EntryListKind): ReturnType<typeof parseEntryList> {
  const parsed = parseEntryList(content, kind), config = ENTRY_CONFIGS[kind];
  const problem = config.shape === "outcomes" ? orderConfirmationProblem(content, config) : undefined;
  if (problem === undefined) return parsed;
  return parsed.success ? { success: false, error: problem, readable: { ...parsed.data, malformed: [] } } : { ...parsed, error: `${parsed.error}; ${problem}` };
}

/** Receipts have independent write-once provenance and no projection. */
export const ROUTING_RECEIPT_REGISTRATIONS = (["personal/routing-receipt", "project-inbox/routing-receipt"] as const)
  .map((kind) => defineKindRegistration({ kind, parser: parseRoutingReceipt }));
