/** arc entry remove: take entries out of one list with a kind and a reason, each only while it is as its decider saw it */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import { fillingListWarnings } from "../store/filling-lists.js";
import { sameReference } from "../store/identity.js";
import { entryRemoveStep } from "../store/pre-flip-steps.js";
import { RemovalKindSchema, RemovalReasonSchema, type RemovalRecord } from "../store/removal-record.js";
import type { Mutation } from "../store/write.js";
import { mayRemoveEntry } from "./admission.js";
import { planItemRemovals, refuseKept } from "./direction-remove.js";
import { listRecords, runDecision, type DecisionPlan, type InboxDecision, type LeftEntry } from "./decision.js";
import { checkEntryRequest, readEntryRequest } from "./entry-request.js";
import { LeftEntryResultSchema, leftEntryResult, NamedEntrySchema, refusedRequest, RefusedRequestSchema } from "./entry-set-result.js";
import { withoutEntry } from "./entry-text.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { leaveInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { changedEntry, entryQueued, keptGone, type EntryName, type EntryVerdict } from "./left-entry.js";
import { readBackLists } from "./list-readback.js";
import { isDirection, resolveAnyList, type NamedList, type ResolvedDirection, type ResolvedEntryList } from "./lists.js";
import { findNamedEntry } from "./named-entry.js";
import { listsRead, readNamedLists, refuseRepeatedEntry, type NamedLists } from "./named-lists.js";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { failure } from "./refusals.js";
import { leaveHiding, removalRecord } from "./removal.js";
import { InboxRowSchema, InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRefusal, type InboxRow, type InboxWarning } from "./types.js";

/** one entry's removal, as a request gives it. `kept` names the entry that stays in its place, at the version compared. */
const EntryRemovalSchema = z.strictObject({ id: InboxRowSchema.shape.id, from: z.string().min(1), expectedVersion: InboxRowSchema.shape.version,
  as: RemovalKindSchema, reason: RemovalReasonSchema,
  kept: z.string().regex(/^.+:[0-9a-f]{8}$/u, "Expected the entry that stays as <list>:<id>").optional(), keptVersion: InboxRowSchema.shape.version.optional() })
  .superRefine((removal, issues) => {
    const refuse = (field: "kept" | "keptVersion", message: string): void => { issues.addIssue({ code: "custom", path: [field], message }); };
    const { as, kept, keptVersion } = removal, named = kept !== undefined || keptVersion !== undefined;
    if (named && as !== "duplicate" && as !== "folded") refuse("kept", `A removal as ${as} names no entry that stays`);
    else if (kept === undefined && (named || as === "duplicate")) refuse("kept", `A removal as ${as} ${named ? "gives the version of" : "names"} the entry that stays, as <list>:<id>`);
    else if (kept !== undefined && keptVersion === undefined) refuse("keptVersion", "The entry that stays is named with the version it was compared at");
  });
/** the removals of several entries of one list, each named once */
export const EntryRemoveRequestSchema = z.strictObject({ schemaVersion: z.literal(1), entries: z.array(EntryRemovalSchema).min(1) });
/** one entry's removal: where the entry is, the version its decider saw, why it goes, and the entry that stays if there is one */
export type EntryRemovalRequest = z.infer<typeof EntryRemovalSchema>;

/** an entry that is gone from its list. an outcome also says how many entries it left at the end of the last list. */
const RemovedEntrySchema = NamedEntrySchema.extend({ outcome: z.literal("removed"), entriesMoved: z.number().int().nonnegative().optional() });
/** each entry's outcome in the order the request names them, or the refusal of the whole request */
export const EntryRemoveResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("entry-remove"), state: z.literal("settled"),
    entries: z.array(z.discriminatedUnion("outcome", [RemovedEntrySchema, LeftEntryResultSchema])),
    warnings: z.array(InboxWarningSchema).optional() }),
  RefusedRequestSchema.extend({ mode: z.literal("entry-remove") }),
]);
/** the registered removal result */
export type EntryRemoveResult = z.infer<typeof EntryRemoveResultSchema>;

interface NamedRemoval extends EntryName { expectedVersion: string; why: Pick<RemovalRecord, "kind" | "reason">; kept: (EntryName & { expectedVersion: string }) | null }
interface PlannedRemoval { entry: NamedRemoval; row: InboxRow; kept: RemovalRecord["kept"] }
interface RemovedEntries { records: ReadonlyMap<NamedRemoval, RemovalRecord>; warnings: InboxWarning[];
  /** the entries that each removed outcome left behind, null for an entry */
  behind?: ReadonlyMap<NamedRemoval, number | null> }

/** every record a removal is decided from, with the lists of the entries that stay among `lists`. the queue is read only for
 * a personal inbox, whose entries it alone can hold back. */
interface RemovalRecords extends Pick<EntryReadings, "receipts" | "home"> { list: NamedList; lists: NamedLists<NamedList>; queue: QueueState | null; partial: PartialErrandRead }

const KINDS = RemovalKindSchema.options.join(", ");

/** read a set of removals from its JSON
 * @param content - the request's text
 * @returns the removals, or the refusal of a request that is not in the registered shape
 */
export function readEntryRemovals(content: string): InboxOutcome<EntryRemovalRequest[]> {
  const request = readEntryRequest(content, EntryRemoveRequestSchema,
    `schemaVersion: 1 and an entries array, each entry with id, from and expectedVersion as \`arc inbox <list> --json\` (or \`arc direction --json\` for project-direction and \`arc direction --personal --json\` for personal-direction) lists them, as (${KINDS}), a reason of one line and at most 300 characters, and kept and keptVersion where another entry stays in its place`);
  return request.status === "refused" ? request : { status: "ok", result: request.result.entries };
}

/** check one removal as a command's options give it
 * @param given - the entry, and whatever was given for the rest
 */
export function readEntryRemoval(given: Pick<EntryRemovalRequest, "id" | "from" | "expectedVersion"> & Record<string, unknown>): InboxOutcome<EntryRemovalRequest> {
  return checkEntryRequest(given, EntryRemovalSchema,
    `--as (${KINDS}), --reason in one line of at most 300 characters, and --kept <list>:<id> with --kept-version where another entry stays in this one's place`);
}

/** remove the entries named from their one list, in one write that records why. each that cannot be removed is left as it
 * is and named, and the rest go.
 * @param removals - each entry once, all from one list
 * @param context - store, identity and worktree
 */
export async function removeEntries(removals: readonly EntryRemovalRequest[], context: InboxContext): Promise<EntryRemoveResult> {
  if (!context.store.capabilities.stateOffBranch) return refused(failure("unsupported", "arc entry remove requires stateOffBranch capability.", entryRemoveStep()).refusal);
  const named = removals.map(nameRemoval);
  const settled = await runDecision(removalDecision(named, context), { store: context.store,
    provenance: ({ records }) => ({ verb: "entry-remove", lifecycleAction: "remove", removals: [...records.values()] }) });
  if (settled.status === "refused") return refused(settled.refusal);
  const { left, written } = settled.result;
  const entries = named.map(entry => {
    const stayed = left.find(({ entry: named }) => named === entry);
    if (stayed !== undefined) return leftEntryResult(entry, stayed.refusal);
    if (!written?.result.records.has(entry)) throw new Error(`${entry.list}:${entry.id} was neither removed nor left`);
    const behind = written.result.behind?.get(entry) ?? null;
    return { id: entry.id, list: entry.list, outcome: "removed" as const, ...(behind === null ? {} : { entriesMoved: behind }) };
  });
  const warnings = [...written?.result.warnings ?? [], ...fillingListWarnings(written?.batch)];
  return { schemaVersion: 1, mode: "entry-remove", state: "settled", entries, ...(warnings.length === 0 ? {} : { warnings }) };
}

function refused(refusal: InboxRefusal): EntryRemoveResult { return { ...refusedRequest(refusal), mode: "entry-remove" }; }

function nameRemoval({ id, from, expectedVersion, as, reason, kept, keptVersion }: EntryRemovalRequest): NamedRemoval {
  const at = kept?.lastIndexOf(":") ?? 0;
  return { id, list: from, expectedVersion, why: { kind: as, reason },
    kept: kept === undefined || keptVersion === undefined ? null : { list: kept.slice(0, at), id: kept.slice(at + 1), expectedVersion: keptVersion } };
}

function removalDecision(entries: readonly NamedRemoval[], context: InboxContext): InboxDecision<NamedRemoval, RemovalRecords, PlannedRemoval, RemovedEntries> {
  return {
    entries, whenLeft: "write-the-rest",
    read: () => readRemovalRecords(entries, context),
    judge: (entry, records) => judgeRemoval(entry, entries, records, context),
    plan: (passed, { list, partial }) => ({ status: "ok", result: isDirection(list) ? removeItems(passed, list, context.identity)
      : planRemovals(passed, list, context.identity, unreadInFlight(partial)) }),
  };
}

/** read the one list, the lists of the entries that stay, and what else can hold an entry back. both kinds of list are read
 * together, so that an entry that stays in the same list is judged from the copy that the other is taken out of. a list of an
 * entry that stays, when it cannot be read, is no refusal here: it leaves only the entries that name it. */
async function readRemovalRecords(entries: readonly NamedRemoval[], context: InboxContext): ReturnType<InboxDecision<NamedRemoval, RemovalRecords, PlannedRemoval, RemovedEntries>["read"]> {
  if (!SlugSchema.safeParse(context.identity).success) return failure("identity-missing", "Removing an entry requires a valid ARC identity.", "Configure your ARC identity, then retry.");
  const named = new Set(entries.map(({ list }) => list));
  const lists = await readNamedLists([...named, ...entries.flatMap(entry => entry.kept === null || refuseKept(entry, entry.kept) !== null ? [] : [entry.kept.list])], context, resolveAnyList);
  const sources: NamedLists<NamedList> = new Map([...lists].filter(([selector]) => named.has(selector)));
  for (const source of sources.values()) if (source.status === "refused") return source;
  const [list, ...others] = listsRead(sources);
  if (list === undefined) throw new Error("a removal names at least one entry");
  if (others.length > 0) return failure("invalid-input", `The request names entries of ${[list, ...others].map(({ selector }) => selector).join(" and ")}. Nothing was written.`,
    "Remove from one list at a time: give each list a request of its own.");
  const repeated = refuseRepeatedEntry(entries, sources);
  if (repeated !== null) return repeated;
  const queue = list.inbox === "personal" ? await readQueueState(context) : null;
  if (queue?.status === "refused") return queue;
  const { receipts, home, partial } = shareEntryReadings(context);
  return { status: "ok", result: { observed: [...listRecords(list), ...listsRead(lists), ...(queue === null ? [] : [queue.result])],
    records: { list, lists, queue: queue?.result ?? null, partial: await partial(), receipts, home } } };
}

async function judgeRemoval(entry: NamedRemoval, request: readonly NamedRemoval[], records: RemovalRecords, context: InboxContext): Promise<EntryVerdict<PlannedRemoval>> {
  const { list, queue, partial, receipts, home } = records;
  const found = await findNamedEntry(entry, list, context, receipts, home);
  if (found.status === "refused") return found;
  const row = found.result, may = mayRemoveEntry(list, context.identity);
  if (may.status === "refused") return failure(may.refusal.code, may.refusal.condition,
    `Ask ${list.owner ?? "the list's owner"} to remove the entry, or leave it in place.`);
  const inFlight = leaveInFlight(entry, { row, inbox: list.inbox }, partial);
  if (inFlight !== null) return inFlight;
  if (queue?.members.some(member => member.inbox === "personal" && member.id === row.id)) return entryQueued(entry);
  const hiding = leaveHiding(list, row);
  if (hiding !== null) return hiding;
  if (entry.kept === null) return { status: "ok", result: { entry, row, kept: undefined } };
  const stays = refuseKept(entry, entry.kept) ?? await judgeKept(entry.kept, request, records, context);
  return stays.status === "refused" ? stays : { status: "ok", result: { entry, row, kept: { list: stays.result.reference, id: entry.kept.id } } };
}

/** judge the entry that is to stay: in its list at the version compared, and not named for removal by the same request.
 * whoever holds it may, since only its text has to outlast this removal.
 * @returns the list it stays in, or why the other entry is left
 */
async function judgeKept(kept: EntryName & { expectedVersion: string }, request: readonly NamedRemoval[],
  { list, lists, receipts, home: openHome }: RemovalRecords, context: InboxContext): Promise<EntryVerdict<NamedList>> {
  const home = lists.get(kept.list);
  if (home === undefined) throw new Error(`${kept.list} was not read with the request that names it`);
  // a list that never was, or that went with its design unit, holds the entry no more than an emptied one does
  if (home.status === "refused") return home.refusal.code === "not-found" || home.refusal.code === "destination-refused" ? keptGone(kept, home.refusal) : home;
  if (sameReference(home.result.reference, list.reference) && request.some(({ id }) => id === kept.id)) return keptGone(kept, null);
  const found = await findNamedEntry(kept, home.result, context, receipts, openHome);
  if (found.status === "ok") return { status: "ok", result: home.result };
  const { code, foundVersion } = found.refusal;
  if (code === "entry-gone" || code === "entry-held") return keptGone(kept, found.refusal);
  return code === "changed-entry" && foundVersion !== undefined ? changedEntry(kept, foundVersion, "--kept-version") : found;
}

/** take each entry out of the list's text in turn, leaving one whose removal would change how the rest reads */
function planRemovals(passed: readonly PlannedRemoval[], list: ResolvedEntryList, identity: string, warning: InboxWarning | null): DecisionPlan<NamedRemoval, RemovedEntries> {
  const records = new Map<NamedRemoval, RemovalRecord>(), left: LeftEntry<NamedRemoval>[] = [];
  let writes: Mutation[] = [], content = list.saved?.content ?? "";
  for (const { entry, row, kept } of passed) {
    const without = withoutEntry(content, list.kind, row.id);
    const write: Mutation = { action: "put", reference: list.reference, expected: list.saved?.version ?? null, content: without };
    const unfit = readBackLists([write], [{ list, written: [], removed: [row.id, ...[...records.values()].map(({ id }) => id)] }]);
    if (unfit !== null) { left.push({ entry, refusal: unfit.verdict.refusal }); continue; }
    records.set(entry, removalRecord(list, row, { ...entry.why, ...(kept === undefined ? {} : { kept }) }, identity));
    content = without;
    writes = [write];
  }
  return { writes, left, result: { records, warnings: warning === null ? [] : [warning] } };
}

/** take items out of a direction document, where an outcome's own entries stay */
function removeItems(passed: readonly PlannedRemoval[], list: ResolvedDirection, identity: string): DecisionPlan<NamedRemoval, RemovedEntries> {
  const { writes, removed, left } = planItemRemovals(passed.map(({ entry }) => entry), list), gone = passed.filter(({ entry }) => removed.has(entry));
  const records = new Map(gone.map(({ entry, row, kept }) => [entry, removalRecord(list, row, { ...entry.why, ...(kept === undefined ? {} : { kept }) }, identity)]));
  return { writes, left, result: { records, behind: removed, warnings: [] } };
}
