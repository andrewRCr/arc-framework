/** an order as its displays show it: the document that the store holds, beside the units already listed */
import { localCalendarDate } from "../local-calendar-date.js";
import type { DirectionDocument } from "../inbox/direction-name.js";
import type { Store } from "../store/contract.js";
import { recordReferences } from "../store/identity.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import { resolveTaskListCursor } from "../task-list/cursor.js";
import type { TaskListCursorFileResult } from "../task-list/file-cursor.js";
import { workOutDirection } from "./direction.js";
import type { UnitRecords } from "./names.js";
import { readDirection, type ReadableDirection } from "./read-direction.js";
import type { Direction } from "./schema.js";

/** what a display of the order is worked out from, beside the document */
export interface DirectionSetting {
  readonly store: Pick<Store, "read">;
  /** the project's units, which the caller has listed */
  readonly units: Pick<UnitRecords, "standing" | "facts">;
  readonly now: Date;
}

/** read the project's order for a view that has its units at hand. it never throws for how the document is stored. */
export async function readProjectDirection(setting: DirectionSetting): Promise<Direction> {
  const read = await readDirection(setting.store, { document: "project" });
  if (read.kind === "readable") return workOutRead("project", read, setting);
  return read.kind === "absent" ? read : { kind: "unreadable", condition: read.reason, remedy: read.remedy };
}

/** work out what the displays show of a document that was read. beyond it, this reads the task list of each unit that is
 * building and named.
 * @param name - which document it is
 */
export async function workOutRead(name: DirectionDocument, { list, version, conflicts, documentConflicts }: ReadableDirection, { store, units, now }: DirectionSetting): Promise<Direction> {
  return workOutDirection({ name, document: list, version, conflicts, documentConflicts, today: localCalendarDate(now),
    standing: units.standing, facts: units.facts, readTaskCursor: unit => readTaskCursor(store, unit) });
}

/** a task list that is missing, refused or in conflict costs its unit the task in hand, and stops nothing */
async function readTaskCursor(store: Pick<Store, "read">, { reference: { owner } }: LifecycleEntry): Promise<TaskListCursorFileResult | null> {
  const read = await store.read({ reference: recordReferences["work-item/task-list"](owner) }).catch(() => null);
  return read?.status === "ok" && read.result.conflicts.length === 0 ? resolveTaskListCursor(read.result.content) : null;
}
