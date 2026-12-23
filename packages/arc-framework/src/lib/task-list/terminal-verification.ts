/** the terminal Verification phase's one parent task, read from the task list's structure */
import type { TaskListStructureEvent } from "./scanner.js";

type ParentEvent = Extract<TaskListStructureEvent, { type: "parent" }>;

/** the one verification parent, or why the list names none */
export type TerminalVerificationTask =
  | { readonly status: "found"; readonly parent: ParentEvent }
  | { readonly status: "absent"; readonly reason: string };

/** find the unique parent of the unique, last phase titled Verification, among unique parent IDs */
export function findTerminalVerificationTask(events: readonly TaskListStructureEvent[]): TerminalVerificationTask {
  const phases = events.filter(event => event.type === "phase");
  const phase = phases.at(-1);
  if (phase?.title !== "Verification" || phases.filter(({ title }) => title === "Verification").length !== 1) {
    return { status: "absent", reason: "The task list has no unique terminal Verification phase." };
  }
  const parents = events.filter((event): event is ParentEvent => event.type === "parent");
  const end = events.find(event => event.line > phase.line && event.type === "section")?.line ?? Infinity;
  const verification = parents.filter(({ line }) => line > phase.line && line < end);
  const parent = verification[0];
  if (parent === undefined || verification.length !== 1 || new Set(parents.map(({ item }) => item.id)).size !== parents.length) {
    return { status: "absent", reason: "The terminal Verification phase does not name one unique verification task." };
  }
  return { status: "found", parent };
}
