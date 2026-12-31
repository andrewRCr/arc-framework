/** what each name on a `Work` line means: the design unit it fits, and where that unit stands */
import { validatePriority } from "../kernel/schema/vocabulary.js";
import type { ProjectReadinessFact } from "../status/project-view.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import type { StandingLifecycleSelection } from "../store/lifecycle-standing.js";
import type { TaskListCursorFileResult } from "../task-list/file-cursor.js";
import { deriveState } from "../work-unit/lifecycle-resolver.js";
import type { TaskInHand, UnitState } from "./schema.js";

/** the project's design units as its view has already read them, and the one read that is added to those */
export interface UnitRecords {
  readonly standing: StandingLifecycleSelection;
  /** the view's readiness facts, one for each standing unit */
  readonly facts: readonly ProjectReadinessFact[];
  /** read the task list of a unit that is building. null, and never an error, when it has none or it cannot be read. */
  readonly readTaskCursor: (unit: LifecycleEntry) => Promise<TaskListCursorFileResult | null>;
}

/** why a name says no state: it fits no unit by the name that unit has now, more than one open unit has it, or the record
 * of a unit with it cannot be read */
export type UnsettledName = "unmatched" | "ambiguous" | "unreadable";
/** what one name reads as */
export type NameReading = { readonly state: UnitState } | { readonly unsettled: UnsettledName };

/** find where the unit of each name stands, reading the task list of a unit that is building once
 * @returns a reading for each name given
 */
export async function readNames(names: Iterable<string>, records: UnitRecords): Promise<ReadonlyMap<string, NameReading>> {
  const match = matchNames(records.standing), waits = waitsOf(records);
  return new Map(await Promise.all([...new Set(names)].map(async (name): Promise<[string, NameReading]> => {
    const unit = match(name);
    return [name, typeof unit === "string" ? { unsettled: unit } : { state: await readState(unit, waits, records) }];
  })));
}

/** find the units that no name given means: each that is running, in the order of their names, and how many are ready. a
 * unit whose own name is not settled is in neither. it reads no task list. */
export function findUnnamed(names: ReadonlySet<string>, records: UnitRecords): { readonly running: readonly string[]; readonly ready: number } {
  const waits = waitsOf(records), running: string[] = [];
  let ready = 0;
  for (const unit of records.standing.entries) {
    const { name } = unit.reference.owner, kind = names.has(name) ? undefined : stateKind(unit, waits);
    if (kind === "ready") ready++;
    else if (kind !== undefined && RUNNING.has(kind)) running.push(name);
  }
  return { running: running.sort(), ready };
}

const RUNNING: ReadonlySet<UnitState["kind"]> = new Set(["in-design", "building", "landing"]);

/** say whether a unit in a state is running: started, not shipped, and neither paused nor parked */
export function isRunning({ kind }: UnitState): boolean { return RUNNING.has(kind); }

/** say whether a unit has shipped, whatever else its record still says about it */
export function hasShipped({ phase, location }: LifecycleEntry): boolean { return deriveState({ phase, location }) === "shipped"; }

/** match a name by the rule that already chose the standing units: the open unit of that name, or else the latest shipped one
 * @returns a matcher that gives the unit, or why the name settles on none
 */
export function matchNames({ entries, clashes, failClosedNames }: StandingLifecycleSelection): (name: string) => LifecycleEntry | UnsettledName {
  const units = new Map<string, LifecycleEntry>(entries.map(unit => [unit.reference.owner.name, unit]));
  // two units that both gave a name up leave no unit with it
  const ambiguous = new Set<string>(clashes.filter(({ kind }) => kind === "current-name").map(({ slug }) => slug));
  return name => failClosedNames.has(name) ? "unreadable" : ambiguous.has(name) ? "ambiguous" : units.get(name) ?? "unmatched";
}

/** put names in place of one that a `Work` line lists, and keep the rest in its order. a name stands on the line once, where it
 * comes first. */
export function replaceName(work: readonly string[], name: string, putIn: readonly string[]): readonly string[] {
  return [...new Set(work.flatMap(each => each === name ? putIn : [each]))];
}

/** the dependencies of each standing unit that are not met, by the unit's name */
type Waits = ReadonlyMap<string, readonly string[]>;

function waitsOf({ facts }: Pick<UnitRecords, "facts">): Waits {
  return new Map(facts.map(({ slug, unsatisfiedDependencies }) => [slug, unsatisfiedDependencies]));
}

async function readState(unit: LifecycleEntry, waits: Waits, { readTaskCursor }: UnitRecords): Promise<UnitState> {
  const kind = stateKind(unit, waits), priority = validatePriority(unit.fields.priority);
  if (kind === "shipped") return { kind };
  if (kind === "waiting") return { kind, priority, unmet: [...unmetBy(unit, waits)] };
  return kind === "building" ? { kind, priority, task: taskInHand(await readTaskCursor(unit)) } : { kind, priority };
}

/** the kind of state a unit is in. a pause says more than an open unit's place, and nothing about one that shipped. */
function stateKind(unit: LifecycleEntry, waits: Waits): UnitState["kind"] {
  const state = deriveState({ phase: unit.phase, location: unit.location });
  if (state !== "shipped" && unit.fields.pause !== null) return "paused";
  switch (state) {
    case "provisional": return "not-planned";
    case "planned": return unmetBy(unit, waits).length === 0 ? "ready" : "waiting";
    case "planning": return "in-design";
    case "active": return "building";
    case "integrating": return "landing";
    case "parked": case "shipped": return state;
    case "nonexistent": throw new Error(`Design unit ${unit.reference.owner.name} is listed without a place.`);
  }
}

function unmetBy(unit: LifecycleEntry, waits: Waits): readonly string[] {
  const { name } = unit.reference.owner, unmet = waits.get(name);
  // without its fact a unit would read as ready
  if (unmet === undefined) throw new Error(`Design unit ${name} is listed without a readiness fact.`);
  return unmet;
}

function taskInHand(read: TaskListCursorFileResult | null): TaskInHand {
  if (read?.status === "found") return { status: "found", id: read.cursor.leaf.id, title: read.cursor.leaf.title };
  return { status: read?.status === "no-open-task" ? "no-open-task" : "unknown" };
}

const WORDS: Readonly<Record<Exclude<UnitState["kind"], "waiting" | "building">, string>> = {
  "not-planned": "not planned yet", ready: "ready", "in-design": "in design", landing: "landing", paused: "paused", parked: "parked", shipped: "shipped",
};

/** say a unit's state in the words that every display prints after its name, an open unit's priority last */
export function describeUnitState(state: UnitState): string {
  const words = state.kind === "waiting" ? `waits on ${state.unmet.map(name => `\`${name}\``).join(", ")}`
    : state.kind === "building" ? `building, ${describeTask(state.task)}` : WORDS[state.kind];
  return state.kind === "shipped" ? words : `${words} · ${state.priority}`;
}

function describeTask(task: TaskInHand): string {
  if (task.status === "found") return `task ${task.id}: ${task.title}`;
  return task.status === "unknown" ? "task unknown" : "no open task";
}
