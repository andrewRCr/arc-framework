/** One anchored metadata write for a session's handoff decisions. */
import { describeRecordConflicts } from "../store/conflict-diagnostics.js";
import type { Store } from "../store/contract.js";
import type { GitExec } from "../git/exec.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../store/operational-sync.js";
import { HandoffWriteRequestSchema, type HandoffWriteServiceResult } from "./write-schema.js";
import { sameOwner } from "../store/identity.js";
import { resolveCurrentWorkUnit, type CurrentWorkUnitResolution } from "../store/current-work-unit.js";
import { describeEndedUnit } from "./ended-unit.js";
import { pullBeforeHandoff } from "./pull-first.js";
import { WritePlacementSchema } from "../store/placement.js";
import { writeMetaStateAtHandoff, writeMetaCommitAtHandoff, writeMetaSessionType, writeMetaNextAction,
  writeMetaSessionContext, findMetaSessionContextBoundary } from "../store/kinds/meta/writers.js";
import { reportHandoffTripwires } from "./tripwires.js";
import { isGitObjectId } from "../git/object-id.js";
import { CommitShaSchema } from "../store/links.js";
import { handoffWriteStep } from "../store/pre-flip-steps.js";
import { localCalendarDate } from "../local-calendar-date.js";

/** take in remote state, then write one current work unit's handoff and maintain its selected store locally
 * @param input - authored request and invocation-scoped runtime ports
 * @returns a complete refusal or the landed anchors and maintenance report
 */
export async function runHandoffWrite(input: { cwd: string; request: unknown; store: Store; exec: GitExec; sync?: StoreSyncPort;
  writeNotice?: (line: string) => void }): Promise<HandoffWriteServiceResult> {
  const { store } = input;
  if (!store.capabilities.stateOffBranch) return refused("unsupported-handoff", "arc handoff write requires a store with stateOffBranch capability.", handoffWriteStep());
  const request = HandoffWriteRequestSchema.safeParse(input.request);
  if (!request.success) return refused("invalid-handoff-request", request.error.message, "Use arc schema get handoff-write-request and repair the request.");
  const boundary = findMetaSessionContextBoundary(request.data.sessionContext);
  if (boundary !== null) return refused("invalid-handoff-request", `Session Context line ${String(boundary.line)} would end the section: ${boundary.text}`,
    "Rewrite that line as contained Session Context prose and retry arc handoff write.");
  const sync = input.sync ?? bindStoreSyncPort(store);
  const before = await resolveCurrentWorkUnit({ cwd: input.cwd, store });
  const pulled = await pullBeforeHandoff(sync, input.writeNotice);
  if (pulled.status === "refused") return pulled;
  const current = await resolveCurrentWorkUnit({ cwd: input.cwd, store });
  if (current.status !== "resolved") return await unresolvedUnit(input, current);
  const [started, landing] = [before.status === "resolved" ? before.candidate.reference.owner : undefined, current.candidate.reference.owner];
  if (started !== undefined && !sameOwner(started, landing)) return refused("no-current-work-unit",
    `This checkout changed from design unit ${started.name} to ${landing.name} while the remote was read. Nothing was written.`,
    "Check which design unit this checkout should hold with arc locus, then run arc handoff write again for that one.");
  if (handedOffElsewhere(before, current)) return refused("newer-handoff",
    `The pull brought in a newer handoff for design unit ${current.candidate.reference.owner.name}, which this one would replace. Nothing was written.`,
    "Read the newer handoff with arc view meta, carry over what still holds, and run arc handoff write again.");
  const read = await store.read({ reference: current.candidate.reference });
  if (read.status === "refused") return read;
  const meta = read.result;
  if (meta.conflicts.length > 0) return refused("work-unit-unreadable",
    `The current design unit's meta has unresolved conflicts.${describeRecordConflicts(meta.conflicts)}`,
    "Resolve its meta conflicts and retry arc handoff write.");
  const version = await store.version();
  if (version.status === "refused") return version;
  const head = await readHead(input);
  if (head === null) return refused("git-head-unresolved", "The checkout's HEAD could not be resolved.",
    "Repair HEAD in the design unit's checkout and retry arc handoff write.");
  let content = writeMetaSessionContext(meta.content, datedSessionContext(request.data.sessionContext));
  content = writeMetaNextAction(content, request.data.nextAction);
  content = writeMetaSessionType(content, request.data.sessionType ?? null);
  content = writeMetaStateAtHandoff(content, version.result);
  content = writeMetaCommitAtHandoff(content, head);
  const write = await store.write({ action: "put", reference: meta.reference, expected: meta.version, content,
    placement: WritePlacementSchema.parse(meta.placement), provenance: { verb: "handoff-write", lifecycleAction: "handoff", codeHead: CommitShaSchema.parse(head) } });
  if (write.status === "refused") return write;
  const maintained = await maintainAfterWrite(sync);
  return { status: "written", reference: write.result.reference, stateAtHandoff: version.result, commitAtHandoff: head,
    maintenance: maintained.maintenance, diagnostics: [...pulled.unchecked === null ? [] : [pulled.unchecked], ...maintained.diagnostics] };
}
async function unresolvedUnit(input: { cwd: string; store: Store }, current: Exclude<CurrentWorkUnitResolution, { status: "resolved" }>): Promise<HandoffWriteServiceResult> {
  if (current.status === "unbound") return refused("no-current-work-unit", current.unbound.reason,
    current.unbound.exits.map(action => action.text).join("; "));
  // an ending that cannot be read leaves the general refusal below
  const ended = current.status === "none" ? await describeEndedUnit(input).catch(() => null) : null;
  if (ended !== null) return refused("no-current-work-unit", ended.condition, ended.remedy);
  return refused("no-current-work-unit", `This checkout does not resolve one current design unit. ${current.warnings.join(" ")}`,
    "Run arc handoff write from the design unit's checkout; resolve any ambiguous checkout claims first.");
}
/** every handoff records the state it was written at, so a changed value is another checkout's handoff */
function handedOffElsewhere(before: CurrentWorkUnitResolution, after: Extract<CurrentWorkUnitResolution, { status: "resolved" }>): boolean {
  const [held, pulled] = [before.status === "resolved" ? before.candidate.record : undefined, after.candidate.record];
  return held !== undefined && pulled !== undefined && held.stateAtHandoff !== pulled.stateAtHandoff;
}
function refused(code: "invalid-handoff-request" | "no-current-work-unit" | "git-head-unresolved" | "unsupported-handoff" | "work-unit-unreadable" | "newer-handoff", condition: string, text: string): HandoffWriteServiceResult {
  return { status: "refused", refusal: { code, class: "recoverable", condition, remedy: { text } } };
}
async function readHead(input: { cwd: string; exec: GitExec }): Promise<string | null> {
  try {
    const head = (await input.exec("git", ["rev-parse", "--verify", "HEAD^{commit}"], { cwd: input.cwd })).stdout.trim();
    return isGitObjectId(head) ? head : null;
  } catch { return null; }
}
async function maintainAfterWrite(sync: StoreSyncPort) {
  try { return { maintenance: reportHandoffTripwires({ maintenance: await sync.maintain() }), diagnostics: [] }; }
  catch (error) { return { maintenance: reportHandoffTripwires({}), diagnostics: [`Handoff landed; local maintenance failed: ${error instanceof Error ? error.message : String(error)}`] }; }
}

function datedSessionContext(context: string): string {
  // a carried-forward context can start with the previous handoff's stamp
  const body = context.replace(/^_Written \d{4}-\d{2}-\d{2}\._(?:\r?\n\r?\n|$)/u, "");
  const date = "_Written " + localCalendarDate(new Date()) + "._";
  return body === "" ? date : date + "\n\n" + body;
}
