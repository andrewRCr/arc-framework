/** a project's design units in a checked store, read as the project view reads them */
import { ArchiveQuarterSchema, SlugSchema } from "../../../../src/lib/kernel/index.js";
import type { UnitRecords } from "../../../../src/lib/direction/names.js";
import { classifyProjectReadinessRecords } from "../../../../src/lib/status/project-view.js";
import { readStoreProjectViewInput } from "../../../../src/lib/status/store-project-input.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { recordReferences, sameReference } from "../../../../src/lib/store/identity.js";
import { writeMetaPause, type MetaRenderOverrides } from "../../../../src/lib/store/kinds/meta/writers.js";
import { readLifecycleView } from "../../../../src/lib/store/lifecycle-view.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import type { WritePlacement } from "../../../../src/lib/store/placement.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { resolveTaskListCursor } from "../../../../src/lib/task-list/cursor.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";

const planning = { state: "Planning", currentWorkflow: "draft-design" } as const;
const placed: Record<string, readonly [MetaRenderOverrides, WritePlacement]> = {
  provisional: [planning, { kind: "backlog", commitment: "provisional" }],
  planned: [planning, { kind: "backlog", commitment: "planned" }],
  parked: [{ state: "Active" }, { kind: "backlog", commitment: "planned" }],
  designing: [planning, { kind: "active" }],
  building: [{ state: "Active" }, { kind: "active" }],
  landing: [{ state: "Integrating", currentWorkflow: "integrate-work-unit" }, { kind: "active" }],
  shipped: [{ state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }],
};
/** where a seeded unit can be put */
export type Standing = "provisional" | "planned" | "parked" | "designing" | "building" | "landing" | "shipped";

/** start an empty project
 * @returns its store, what puts a unit in it, and what reads it as the project view does. `reads` lists each task list read.
 */
export function createProject() {
  const h = createLifecycleHarness(), reads: string[] = [];
  return { ...h, reads,
    add: async (name: string, standing: Standing, fields: MetaRenderOverrides = {}): Promise<StoreRecord> => {
      const [own, placement] = placed[standing] ?? [];
      return h.seedMeta(name, { ...own, ...fields }, placement);
    },
    pause: async (unit: StoreRecord): Promise<void> => {
      const content = writeMetaPause(unit.content, { pausedBy: SlugSchema.parse("test-user"), since: "2026-12-01T00:00:00Z",
        reason: "Held for now", waitsOn: null, resumeNotes: null, open: false });
      lifecycleSuccess(await h.store.write({ ...recordPut(unit, { content }), provenance: { verb: "pause", lifecycleAction: "pause" } }));
    },
    addTasks: (unit: StoreRecord, tasks: string): Promise<StoreRecord> =>
      h.seed(recordReferences["work-item/task-list"](unit.reference.owner), `# Task List: One\n\n## **Phase 1:** All\n\n${tasks}\n`),
    /** a record below the checks that every write meets, to change as an earlier build may have left it */
    stored: ({ reference }: StoreRecord) => {
      const stored = [...h.store.state.records.values()].find(record => sameReference(record.reference, reference));
      if (stored === undefined) throw new Error("Expected a stored record");
      return stored;
    },
    read: async (store: Store = h.store): Promise<UnitRecords> => {
      const view = lifecycleSuccess(await readLifecycleView("/project", store));
      const input = await readStoreProjectViewInput({ cwd: "/project", store, reviewAfterDays: 14 });
      if (input.status === "refused") throw new Error(input.refusal.condition);
      return { standing: view.standing, facts: classifyProjectReadinessRecords(input.result).facts,
        readTaskCursor: async unit => {
          reads.push(unit.reference.owner.name);
          const list = await h.store.read({ reference: recordReferences["work-item/task-list"](unit.reference.owner) });
          return list.status === "refused" ? null : resolveTaskListCursor(list.result.content);
        } };
    },
  };
}
