/** public command results and injected runtime for store-backed entry lists */
import { z } from "zod";
import type { GitExec } from "../git/exec.js";
import type { StoreSyncPort } from "../store/operational-sync.js";
import type { Store } from "../store/contract.js";
import type { ListingOutcome } from "../store/read.js";
import { RemedySchema, type Remedy, type StoreRefusal } from "../store/refusal.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import type { QueueConflict } from "./queue-conflicts.js";

/** shared runtime; time and identity belong to the caller's store binding */
export interface InboxContext {
  store: Store;
  sync?: StoreSyncPort;
  /** where a pull's notices are written; standard error by default */
  writeNotice?: (line: string) => void;
  identity: string;
  now: () => Date;
  random?: () => number;
  key?: () => string;
  /** the worktree the command runs in, from which the clone's open partial Errand is found; without one, none is looked for */
  checkout?: { readonly root: string; readonly exec: GitExec; readonly primary?: true };
}
/** one listed entry, retaining the exact entry and record mutation bases */
export const InboxRowSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{8}$/u), version: z.string().regex(/^v1:[0-9a-f]{16}$/u),
  title: z.string(), section: z.string(), raw: z.string(), fields: z.record(z.string(), z.string()),
  sourceVersion: z.string().min(1), held: z.boolean(),
  survivor: z.strictObject({ home: RoutingListSchema }).optional(),
});
/** a row's version and raw text are exactly what observed-remove merging compares */
export type InboxRow = z.infer<typeof InboxRowSchema>;
/** a named refusal preserves underlying store refusal evidence where available, and lists the queue conflicts behind it */
export interface InboxRefusal { code: string; condition: string; remedy: Remedy; foundVersion?: string; conflicts?: QueueConflict[]; provenance?: StoreRefusal | ListingOutcome }
/** something a command could not check or found odd, told beside a result that it did not stop */
export const InboxWarningSchema = z.strictObject({ code: z.string().min(1), reason: z.string().min(1) });
/** one such report */
export type InboxWarning = z.infer<typeof InboxWarningSchema>;
/** service outcomes retain refusal provenance instead of presenting incomplete data as empty */
export type InboxOutcome<T> = { status: "ok"; result: T } | { status: "refused"; refusal: InboxRefusal };
/** one public listing, including the capture gates' clear/named/refused states */
export const InboxResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox"), state: z.enum(["listed", "clear", "named"]),
    list: z.string(), target: z.string().optional(), entries: z.array(InboxRowSchema),
    pending: z.strictObject({ count: z.number().int().nonnegative(), oldestDate: z.string().nullable(), oldestAgeDays: z.number().nonnegative().nullable() }).optional(),
    retriage: z.strictObject({ text: z.string() }).optional(),
    malformed: z.array(z.strictObject({ id: z.string().regex(/^[0-9a-f]{8}$/u).optional(), section: z.string(), title: z.string(),
      reason: z.string() })).optional(),
  }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox"), state: z.literal("refused"), list: z.string(),
    code: z.string(), reason: z.string(), remedy: RemedySchema, provenance: z.unknown().optional(),
  }),
]);
/** the complete registered listing result */
export type InboxResult = z.infer<typeof InboxResultSchema>;
/** a listing that could not be made */
export type RefusedInboxResult = Extract<InboxResult, { state: "refused" }>;
