/** Read the exact content a stored or local projection base names. */
import type { KindId } from "../catalog.js";
import type { KindDefinition } from "../registry.js";
import type { Store } from "../contract.js";
import type { RecordVersion } from "../identity.js";
import type { StoreRefusal, StoreResult } from "../refusal.js";
import { createHistoryMemo, type HistoryMemo, type RecoveredBase } from "./base-recovery.js";
import type { ObjectFormat } from "./blob-id.js";
import type { RecordEntry } from "./index-schema.js";
import type { ProjectionLocation } from "./location.js";

/** The store and local kept copies a base can name. */
export interface BaseSelectionContext {
  readonly store: Store;
  readonly location: ProjectionLocation;
  readonly format: ObjectFormat;
  readonly memo?: HistoryMemo;
  readonly recoveringBase?: boolean;
  readonly readCopy?: (name: string) => Promise<string>;
  readonly registry?: Readonly<Record<KindId, KindDefinition>>;
}

/** The condition a base read gives where history lists the base's version without its content. */
const UNREADABLE_BASE = "The projected base version is no longer readable.";

/** Whether a refusal is a base read's own for a listed version without content: a failed read, never the edit's refusal. */
export function isUnreadableBase(refusal: StoreRefusal): boolean {
  return refusal.code === "version-conflict" && refusal.condition === UNREADABLE_BASE;
}

/** Read the content a selected base names, without substituting a newer version. */
export async function readBaseContent(context: BaseSelectionContext, entry: RecordEntry, base: RecoveredBase): Promise<StoreResult<string>> {
  if (base.kind === "copy") return { status: "ok", result: base.content };
  if (base.kind === "empty") return { status: "ok", result: "" };
  const current = await context.store.read({ reference: entry.reference });
  if (current.status === "refused") return current;
  if (current.result.version === base.version) return { status: "ok", result: current.result.content };
  return readHistoricalBaseContent(context, entry, base.version);
}

/** Read a stored candidate through the command's history memo. */
export async function readHistoricalBaseContent(
  context: BaseSelectionContext, entry: RecordEntry, version: RecordVersion,
): Promise<StoreResult<string>> {
  const history = await (context.memo ?? createHistoryMemo(context.store)).read(entry.reference);
  if (history.status === "refused") return history;
  const listed = history.result.find(each => each.version === version);
  if (listed !== undefined && listed.content !== null) return { status: "ok", result: listed.content };
  return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [entry.reference],
    condition: UNREADABLE_BASE,
    remedy: { text: listed === undefined
      ? "The record's history no longer holds the version this edit started from. Copy the edit elsewhere, delete the file, run arc sync to lay the stored version, then make the edit again."
      : "Recover the projected file's base from the record history, then save again." } } };
}
