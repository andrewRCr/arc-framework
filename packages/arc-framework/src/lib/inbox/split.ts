/** arc entry split: put several entries in one entry's place, in one write, only while it is as its decider saw it */
import { z } from "zod";
import { fillingListWarnings } from "../store/filling-lists.js";
import { entryEditStep } from "../store/pre-flip-steps.js";
import { areasIn, unlistedAreaWarnings } from "./area-warnings.js";
import { runDecision, type InboxDecision } from "./decision.js";
import { refusedRequest, RefusedRequestSchema } from "./entry-set-result.js";
import { unreadInFlight } from "./in-flight-check.js";
import { judgeInPlace, readInPlace, writeInPlace, type EntryInPlace, type InPlaceRecords } from "./in-place.js";
import type { EntryRefusal } from "./left-entry.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import { leaveHiding } from "./removal.js";
import { readParts } from "./split-parts.js";
import { InboxRowSchema, InboxWarningSchema, type InboxContext, type InboxRow, type InboxWarning } from "./types.js";
import { warnOfWaits } from "./wait-warnings.js";

/** the entry to split, and the parts as Markdown entries */
export interface EntrySplit extends EntryInPlace { parts: string }

const PartSchema = z.strictObject({ id: InboxRowSchema.shape.id, title: z.string(), version: InboxRowSchema.shape.version });
/** the parts in the order given, or why nothing was split */
export const EntrySplitResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("entry-split"), state: z.literal("split"), list: z.string(),
    entries: z.array(PartSchema), warnings: z.array(InboxWarningSchema).optional() }),
  RefusedRequestSchema.extend({ mode: z.literal("entry-split") }),
]);
/** the registered split result */
export type EntrySplitResult = z.infer<typeof EntrySplitResultSchema>;

interface SplitParts { entries: z.infer<typeof PartSchema>[]; warnings: InboxWarning[] }

/** split one entry where it is. every part lands in one write, or none does.
 * @param split - the entry, the version its decider saw, and its parts
 * @param context - store, identity, worktree and random source
 */
export async function splitEntry(split: EntrySplit, context: InboxContext): Promise<EntrySplitResult> {
  if (!context.store.capabilities.stateOffBranch) return refused(failure("unsupported", "arc entry split requires stateOffBranch capability.", entryEditStep()).refusal);
  const settled = await runDecision(splitDecision(split, context), { store: context.store, provenance: () => ({ verb: "entry-split", lifecycleAction: "split" }) });
  if (settled.status === "refused") return refused(settled.refusal);
  const { left: [left], written } = settled.result;
  if (left !== undefined) return refused(left.refusal);
  if (written === null) throw new Error("a split that leaves nothing has a result");
  const { entries } = written.result, warnings = [...written.result.warnings, ...await unlistedAreaWarnings(areasIn(split.parts), context), ...fillingListWarnings(written.batch)];
  return { schemaVersion: 1, mode: "entry-split", state: "split", list: split.list, entries, ...(warnings.length === 0 ? {} : { warnings }) };
}

function refused(refusal: EntryRefusal): EntrySplitResult { return { ...refusedRequest(refusal), mode: "entry-split" }; }

function splitDecision(split: EntrySplit, context: InboxContext): InboxDecision<EntrySplit, InPlaceRecords, { row: InboxRow; list: ResolvedEntryList }, SplitParts> {
  return {
    entries: [split], whenLeft: "write-nothing",
    read: () => readInPlace([split], context, resolveEntryList),
    async judge(entry, records) {
      const found = await judgeInPlace(entry, records, context);
      return found.status === "refused" ? found : leaveHiding(found.result.list, found.result.row, "replacing") ?? found;
    },
    async plan([found], { partial }) {
      if (found === undefined) throw new Error("a split is planned only for an entry that passed");
      const { row, list } = found, parts = readParts(split.parts, row, list, context.random ?? Math.random);
      if (parts.status === "refused") return parts;
      const { writes, landed, left } = writeInPlace([{ entry: split, id: row.id, list, ...parts.result }]), unread = unreadInFlight(partial);
      const placed = (landed.get(split) ?? []).map(({ id, title, version, fields }) => ({ id: id ?? "", title, version, wait: fields["Waits on"] }));
      // a part that keeps the wait of the entry it came from sets none
      const waits = placed.map(({ id, wait }) => ({ list: split.list, id, line: wait === row.fields["Waits on"] ? undefined : wait }));
      return { status: "ok", result: { writes, left, result: { entries: placed.map(({ id, title, version }) => ({ id, title, version })),
        warnings: [...(unread === null ? [] : [unread]), ...await warnOfWaits(waits, context)] } } };
    },
  };
}
