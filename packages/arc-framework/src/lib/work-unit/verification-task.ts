/** Current verification-task authority for a singleton design unit. */
import { z } from "zod";
import { describeRecordConflicts } from "../store/conflict-diagnostics.js";
import type { Store } from "../store/contract.js";
import { RecordVersionSchema, sameOwner, type OwnerIdentity } from "../store/identity.js";
import { readWorkUnit, readWorkUnitTaskList } from "../store/lifecycle-write.js";
import { readReviewWorkUnitByRef, type ReviewWorkUnitLookup } from "../store/review-work-unit.js";
import type { RecordObservation } from "../store/write.js";
import { ParentTaskIdSchema, scanTaskListStructure } from "../task-list/scanner.js";

/** The selected verification parent and the version of the record that carried it. */
export const VerificationTaskEvidenceSchema = z.strictObject({
  id: ParentTaskIdSchema,
  title: z.string().min(1),
  state: z.enum(["open", "deferred", "closed"]),
  version: RecordVersionSchema,
});

/** Public verification-task evidence without a storage mutation. */
export type VerificationTaskEvidence = z.infer<typeof VerificationTaskEvidenceSchema>;

/** A task-list refusal carries the repair for the command that needs it. */
export class VerificationTaskRefusal extends Error {
  constructor(message: string, readonly repair: string, readonly state: "missing" | "unavailable" = "unavailable") {
    super(message);
    this.name = "VerificationTaskRefusal";
  }
}

interface VerificationTaskObservation {
  task: VerificationTaskEvidence;
  observation: RecordObservation;
}

const repairTaskList = "Repair the terminal Verification phase in the design unit's task list, then retry";

function verificationParent(content: string) {
  const scan = scanTaskListStructure(content);
  if (scan.status === "malformed") {
    throw new VerificationTaskRefusal(`The task list is malformed at line ${scan.error.line}. ${scan.error.message}`, repairTaskList);
  }
  const phases = scan.events.filter(event => event.type === "phase");
  const phase = phases.at(-1);
  if (phase?.title !== "Verification" || phases.filter(({ title }) => title === "Verification").length !== 1) {
    throw new VerificationTaskRefusal("The task list has no unique terminal Verification phase.", repairTaskList);
  }
  const parents = scan.events.filter(event => event.type === "parent");
  const end = scan.events.find(event => event.line > phase.line && event.type === "section")?.line ?? Infinity;
  const verification = parents.filter(({ line }) => line > phase.line && line < end);
  const parent = verification[0];
  if (parent === undefined || verification.length !== 1 || new Set(parents.map(({ item }) => item.id)).size !== parents.length) {
    throw new VerificationTaskRefusal("The terminal Verification phase does not name one unique verification task.", repairTaskList);
  }
  return parent;
}

/** Read the current task record for an exact selected generation. */
export async function readVerificationTask(store: Store, owner: OwnerIdentity): Promise<VerificationTaskObservation> {
  const read = await readWorkUnitTaskList(store, owner);
  if (read.status === "refused") throw new VerificationTaskRefusal(read.refusal.condition, read.refusal.remedy.text,
    read.refusal.code === "not-found" ? "missing" : "unavailable");
  const record = read.result;
  if (record.conflicts.length > 0) {
    throw new VerificationTaskRefusal(`The verification task's record is conflicted.${describeRecordConflicts(record.conflicts)}`, repairTaskList);
  }
  const { item, marker } = verificationParent(record.content);
  return {
    task: VerificationTaskEvidenceSchema.parse({ id: item.id, title: item.title,
      state: marker === "x" ? "closed" : marker === "~" ? "deferred" : "open", version: record.version }),
    observation: { reference: record.reference, expected: { version: record.version, conflicts: [] } },
  };
}

/** Read the verified branch's owner, including a work unit already in the archive. */
export async function readCheckpointVerificationTask(input: ReviewWorkUnitLookup & { workItem?: OwnerIdentity },
  workUnit: string, headRef: string): Promise<VerificationTaskObservation> {
  if (!input.store.capabilities.stateOffBranch) {
    return readNamedVerificationTask(input.store, workUnit, input.workItem);
  }
  const linked = await readReviewWorkUnitByRef(input, headRef);
  if (linked === null || linked.name !== workUnit
    || (input.workItem !== undefined && !sameOwner(linked.record.reference.owner, input.workItem))) {
    throw new VerificationTaskRefusal("The approved branch does not identify this design unit's task records.",
      "Restore the link to the design unit on this branch, then retry");
  }
  return readVerificationTask(input.store, linked.record.reference.owner);
}

/** Read the selected work unit or use the repository store's named selection. */
export async function readNamedVerificationTask(store: Store, workUnit: string, owner?: OwnerIdentity): Promise<VerificationTaskObservation> {
  if (owner !== undefined) return readVerificationTask(store, owner);
  const read = await readWorkUnit(store, workUnit);
  if (read.status === "refused") throw new VerificationTaskRefusal(read.refusal.condition, read.refusal.remedy.text);
  return readVerificationTask(store, read.result.reference.owner);
}

/** Refuse a task until its record carries a completed marker. */
export function requireClosedVerificationTask(result: VerificationTaskObservation): VerificationTaskObservation {
  if (result.task.state !== "closed") {
    throw new VerificationTaskRefusal(`Verification task ${result.task.id} is ${result.task.state}.`,
      `Complete verification and close the task with arc task close ${result.task.id}, then retry`);
  }
  return result;
}


/** Task closure projected at the publication ask and never written to the task list. */
export const VerificationTaskProjectionSchema = z.union([
  VerificationTaskEvidenceSchema.extend({
    projectedState: z.literal("closed").optional(),
    closeArgv: z.tuple([z.literal("arc"), z.literal("task"), z.literal("close"), ParentTaskIdSchema, z.literal("--state-only")]).optional(),
  }),
  z.strictObject({ state: z.enum(["missing", "unavailable"]), detail: z.string().min(1), repair: z.string().min(1) }),
]);

/** Projection of the task and any closure the approval needs to authorize. */
export type VerificationTaskProjection = z.infer<typeof VerificationTaskProjectionSchema>;

/** Show approved closure as a projection without replacing the observed marker. */
export async function projectVerificationTask(read: () => Promise<VerificationTaskObservation>): Promise<VerificationTaskProjection> {
  try {
    const { task } = await read();
    if (task.state !== "open") return task;
    return { ...task, projectedState: "closed", closeArgv: ["arc", "task", "close", task.id, "--state-only"] };
  } catch (error) {
    if (!(error instanceof VerificationTaskRefusal)) throw error;
    return { state: error.state, detail: error.message, repair: error.repair };
  }
}
