/** Former names from the listed terminal lineage records. */
import type { StoreRecord } from "./read.js";

/** Group each former name by distinct terminal owner names so callers can decide ambiguity. */
export function buildTerminalAliasMap(records: readonly StoreRecord[]): ReadonlyMap<string, readonly string[]> {
  const aliases = new Map<string, string[]>();
  for (const record of records) {
    const target = record.reference.owner.name;
    for (const former of record.aliases ?? []) {
      if (former === target) continue;
      const targets = aliases.get(former) ?? [];
      if (!targets.includes(target)) targets.push(target);
      aliases.set(former, targets);
    }
  }
  return aliases;
}
