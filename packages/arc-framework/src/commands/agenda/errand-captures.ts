/** project personal captures into backend-specific Errand picker choices */
import { shareEntryReadings } from "../../lib/inbox/entry-readings.js";
import { markSurvivors } from "../../lib/inbox/survivors.js";
import type { InboxContext } from "../../lib/inbox/types.js";
import type { InboxSurvivor } from "../../lib/session-init/inbox-state.js";
import type { AgendaCompileInput } from "./compile-input.js";
import { resolveInboxEntryOperand } from "../../lib/inbox-entry-operand.js";
import { extractReminderEntries } from "../../lib/session-init/inbox-reminders.js";
import { readEntryList, type MalformedListEntry } from "../../lib/store/kinds/entry-list.js";

/** a picker label, its adoption operand and the version a store picker displays */
export interface ErrandCapture { label: string; key: string; version?: string }

interface StoredErrandCapture extends ErrandCapture { id: string; version: string }

/** read the picker entries and name the entries set aside as unreadable */
export async function projectErrandCaptures(content: string, input: AgendaCompileInput): Promise<{
  entries: ErrandCapture[]; unreadable: readonly MalformedListEntry[];
}> {
  const { store, identity } = input.entry;
  if (store?.capabilities.stateOffBranch !== true) {
    return { entries: extractReminderEntries({ content }).entries.map(entry => ({ key: entry.key, label: entry.key })), unreadable: [] };
  }
  const { entries, unreadable } = storeCaptures(content);
  if (typeof input.signals.errand === "string" || entries.length === 0) return { entries, unreadable };
  const slot = input.envelope.inboxState;
  const survivors = slot?.ok ? slot.value.survivors : undefined;
  return { entries: await selectableCaptures(entries, { store, identity: identity ?? "", now: () => new Date() }, survivors), unreadable };
}

function storeCaptures(content: string): { entries: StoredErrandCapture[]; unreadable: readonly MalformedListEntry[] } {
  const parsed = readEntryList(content, "personal/inbox");
  if (!parsed.success) throw new Error(parsed.error);
  const seen = new Set<string>();
  const entries: StoredErrandCapture[] = [];
  for (const entry of parsed.data.entries) {
    if (entry.id === undefined) throw new Error(`Entry ${entry.title} has no valid identity. Persist the list through its store to stamp entry IDs.`);
    if (seen.has(entry.id)) throw new Error(`Duplicate entry identity ${entry.id}. Give each entry a unique _Id:_ before routing it.`);
    seen.add(entry.id);
    if (entry.section !== "Errand") continue;
    const key = `personal:${entry.id}`;
    entries.push({ id: entry.id, key, version: entry.version, label: `${entry.title} (${key})` });
  }
  return { entries, unreadable: parsed.data.malformed };
}

async function selectableCaptures(entries: StoredErrandCapture[], context: InboxContext, survivors?: InboxSurvivor[]): Promise<ErrandCapture[]> {
  if (survivors !== undefined) {
    const moved = new Set(survivors.map(({ id }) => id));
    return entries.filter(({ id }) => !moved.has(id));
  }
  // linked checkouts have no housekeeping probe, so look up destinations among open work only
  const readings = shareEntryReadings(context);
  const list = await readings.list("personal");
  if (list.status === "refused") throw new Error(`${list.refusal.condition} ${list.refusal.remedy.text}`);
  const marked = await markSurvivors(entries, list.result, context, readings.home);
  if (marked.status === "refused") throw new Error(`${marked.refusal.condition} ${marked.refusal.remedy.text}`);
  return marked.result.filter(({ survivor }) => survivor === undefined);
}

/** Classify an explicit seed without weakening the adoption handler's live checks. */
export function resolveErrandCapture(seed: string | null, entries: ErrandCapture[], stateOffBranch: boolean): string | undefined {
  if (seed === null) return undefined;
  if (!stateOffBranch) return entries.find(entry => entry.key === seed)?.key;
  try { return resolveInboxEntryOperand({ literal: seed, stateOffBranch: true }); }
  catch { return undefined; }
}
