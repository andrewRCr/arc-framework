/** why entries were removed, found by their IDs or by period, as one public result */
import { z } from "zod";
import type { KernelRegistry } from "../kernel/index.js";
import { EntryIdSchema, StoredUidSchema, type RecordReference } from "../store/identity.js";
import type { PastRemoval, PastRemovals, PastRemovalsInput } from "../store/past-removals.js";
import { RemedySchema } from "../store/refusal.js";
import { RemovalKindSchema } from "../store/removal-record.js";
import { DIRECTION_NAMES, documentOfKind } from "./direction-name.js";
import { failure, withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRefusal, InboxWarning } from "./types.js";

const DAY_MS = 86_400_000;

/** a list as commands name it, with the UID or the person that tells it from another of that name */
const ListSchema = z.strictObject({ list: z.string().min(1), uid: StoredUidSchema.optional(), identity: z.string().min(1).optional() });
/** one removed entry, under the title and list name it had then */
export const PastRemovalSchema = z.strictObject({
  id: EntryIdSchema, title: z.string(), from: ListSchema, kind: RemovalKindSchema, reason: z.string(), removedAt: z.iso.datetime(),
  removedBy: z.string().min(1), capturedBy: z.string().min(1).optional(), kept: ListSchema.extend({ id: EntryIdSchema }).optional(),
});
type DescribedRemoval = z.infer<typeof PastRemovalSchema>;

/** the result of a search for past removals, naming whatever it could not cover */
export const EntryRemovalsResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("entry-removals"), state: z.literal("searched"),
    removals: z.array(PastRemovalSchema),
    /** the asked IDs with no recorded removal, which an entry deleted by hand has not either */
    notFound: z.array(EntryIdSchema),
    unitsWithoutHistory: z.array(z.strictObject({ name: z.string().min(1), uid: StoredUidSchema })),
    unread: z.array(z.strictObject({ at: z.string().min(1), condition: z.string(), remedy: RemedySchema })),
    personalSearched: z.boolean(),
  }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("entry-removals"), state: z.literal("refused"),
    code: z.string(), reason: z.string(), remedy: RemedySchema, provenance: z.unknown().optional(),
  }),
]);
/** one validated search result */
export type EntryRemovalsResult = z.infer<typeof EntryRemovalsResultSchema>;

/**
 * make the search result discoverable as a public contract
 * @param registry - caller-owned schema registry
 * @returns the same registry
 */
export function registerEntryRemovalsSchema(registry: KernelRegistry): KernelRegistry {
  registry.register(EntryRemovalsResultSchema, { id: "entry-removals-result", version: 1, migrationPosture: "strict-current" });
  return registry;
}

/** the removals that one read of an inbox shows beside its entries, the day the search began, and what it could not cover */
export interface RecentRemovals { readonly removals: readonly DescribedRemoval[]; readonly since: Date; readonly warnings: readonly InboxWarning[] }

/** search both inboxes once for a read that shows entries with their past removals. it covers two review periods, because an
 * entry that came back after a removal is due again one period later, which a single period would just miss.
 * @param input - the project's review period in days
 * @param context - the store to search, and the clock
 */
export async function searchRecentRemovals({ reviewAfterDays }: { reviewAfterDays: number }, { store, now }: Pick<InboxContext, "store" | "now">): Promise<InboxOutcome<RecentRemovals>> {
  if (!store.pastRemovals) throw new Error("The store does not implement pastRemovals");
  // a period longer than the calendar reaches covers everything
  const since = new Date(Math.max(0, now().getTime() - 2 * reviewAfterDays * DAY_MS));
  const found = await store.pastRemovals({ lists: "inboxes", since });
  if (found.status === "refused") return { status: "refused", refusal: withProvenance(found.refusal) };
  return { status: "ok", result: { since, removals: found.result.removals.map(describeRemoval),
    warnings: found.result.unread.map(({ condition, remedy }) => ({ code: "removals-unread", reason: `${condition} ${remedy.text}` })) } };
}

/**
 * search the project inbox, the project's direction document, every design unit's list, and the reader's own personal inbox and
 * direction document
 * @param request - entry IDs, or a calendar date to search from the start of
 * @param context - the store to search
 * @returns the removals newest first, or a refusal for a request that asks for neither or both
 */
export async function findEntryRemovals(request: { readonly ids: readonly string[]; readonly since?: string },
  context: Pick<InboxContext, "store">): Promise<EntryRemovalsResult> {
  const input = searchInput(request);
  if (input.status === "refused") return refusedResult(input.refusal);
  if (!context.store.pastRemovals) throw new Error("The store does not implement pastRemovals");
  const found = await context.store.pastRemovals(input.result);
  return found.status === "refused" ? refusedResult(withProvenance(found.refusal)) : searchedResult(found.result, request.ids);
}

function searchInput({ ids, since }: { readonly ids: readonly string[]; readonly since?: string }): InboxOutcome<PastRemovalsInput> {
  const usage = "Use arc entry removals <id>... with IDs of eight hex digits, or arc entry removals --since <YYYY-MM-DD>.";
  if (ids.length > 0 === (since !== undefined)) return failure("invalid-input", "A search takes either entry IDs or a start date.", usage);
  if (since === undefined) {
    const invalid = ids.find(id => !EntryIdSchema.safeParse(id).success);
    return invalid === undefined ? { status: "ok", result: { lists: "all", ids } } : failure("invalid-input", `${JSON.stringify(invalid)} is not an entry ID.`, usage);
  }
  if (!z.iso.date().safeParse(since).success) return failure("invalid-input", `${JSON.stringify(since)} is not a calendar date.`, usage);
  // without a zone, the time is read on the machine's own calendar, the one the printed dates use
  return { status: "ok", result: { lists: "all", since: new Date(`${since}T00:00:00`) } };
}

function searchedResult({ removals, unitsWithoutHistory, unread, personalSearched }: PastRemovals, ids: readonly string[]): EntryRemovalsResult {
  const seen = new Set(removals.map(({ removal }) => removal.id));
  return { schemaVersion: 1, mode: "entry-removals", state: "searched",
    removals: removals.map(describeRemoval),
    notFound: [...new Set(ids)].filter(id => !seen.has(id)),
    unitsWithoutHistory: [...unitsWithoutHistory], unread: [...unread], personalSearched };
}

/** describe a removal as results print it, with each list under the name commands take
 * @param removal - the removal as the store found it
 */
export function describeRemoval({ removal: { list, kept, ...removal }, removedAt }: PastRemoval): DescribedRemoval {
  return { ...removal, from: namedList(list), removedAt: removedAt.toISOString(), ...kept && { kept: { ...namedList(kept.list), id: kept.id } } };
}

function namedList({ kind, owner }: RecordReference): z.infer<typeof ListSchema> {
  const document = documentOfKind(kind), list = document === null ? "personal" : DIRECTION_NAMES[document];
  if (owner.type === "person") return { list, identity: owner.name };
  if (document !== null) return { list };
  return kind === "project-inbox/inbox" ? { list: "project" } : { list: owner.name, ...owner.uid !== undefined && { uid: owner.uid } };
}

function refusedResult(refusal: InboxRefusal): EntryRemovalsResult {
  return { schemaVersion: 1, mode: "entry-removals", state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...refusal.provenance !== undefined && { provenance: refusal.provenance } };
}
