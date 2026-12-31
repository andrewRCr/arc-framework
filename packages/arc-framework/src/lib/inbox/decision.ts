/** one runner for every inbox decision: read, judge, plan and write, and again when only the records around it changed */
import type { Store } from "../store/contract.js";
import { sameReference, type RecordReference } from "../store/identity.js";
import type { CallerProvenance } from "../store/links.js";
import type { StoreRecord } from "../store/read.js";
import { observeRecords } from "../store/record-observations.js";
import type { StoreRefusal } from "../store/refusal.js";
import { projectDocumentPath } from "../store/target-classification.js";
import type { BatchInput, BatchResult, Mutation, RecordObservation } from "../store/write.js";
import { documentOfKind, titleOfDocument } from "./direction-name.js";
import type { EntryRefusal, EntryVerdict } from "./left-entry.js";
import type { NamedList } from "./lists.js";
import { failure, withProvenance } from "./refusals.js";
import type { InboxOutcome } from "./types.js";

/** how often a decision is tried in all before its records count as changing too fast to write */
export const DECISION_ATTEMPTS = 3;

/** a record a decision was read from, with null for one that does not exist; a resolved list or queue is one as it is */
export interface ReadRecord { reference: RecordReference; saved: StoreRecord | null }
/** an entry the request named that was left as it is, and why */
export interface LeftEntry<Entry> { entry: Entry; refusal: EntryRefusal }

/** a plan for the entries that passed. it can still leave some that only writing them out shows to be unfit, and can
 * name records that it alone depends on. a record it deletes needs no naming, since its version is always compared. no
 * writes means there is nothing left to do. */
export interface DecisionPlan<Entry, Result> {
  result: Result; writes: readonly Mutation[]; left?: readonly LeftEntry<Entry>[]; observed?: readonly ReadRecord[];
}

/** what a command supplies; the runner calls each part again, in this order, on every attempt */
export interface InboxDecision<Entry, Records, Passed, Result> {
  /** read every record the decision depends on, name each in `observed`, and refuse the whole request on what they show */
  read: () => Promise<InboxOutcome<{ records: Records; observed: readonly ReadRecord[] }>>;
  /** the entries the request names, each at the version its decider saw; empty when it names none */
  entries: readonly Entry[];
  /** judge one entry against the records as they now stand */
  judge: (entry: Entry, records: Records) => EntryVerdict<Passed> | Promise<EntryVerdict<Passed>>;
  /** whether one entry that is left leaves the rest to be written, or stops the whole request */
  whenLeft: "write-the-rest" | "write-nothing";
  /** plan one write for all the entries that passed */
  plan: (passed: readonly Passed[], records: Records) => InboxOutcome<DecisionPlan<Entry, Result>> | Promise<InboxOutcome<DecisionPlan<Entry, Result>>>;
}

/** one attempt up to its write: the entries left, and the rest's writes with the observations that must go with them.
 * `planned` is null when the entries that were left leave nothing to write. */
export interface DecisionAttempt<Entry, Result> {
  left: readonly LeftEntry<Entry>[];
  planned: { result: Result; writes: readonly Mutation[]; observations: readonly RecordObservation[] } | null;
}

/** a finished decision; `batch` is null when its plan had nothing to write */
export interface SettledDecision<Entry, Result> {
  left: readonly LeftEntry<Entry>[]; written: { result: Result; batch: BatchResult | null } | null;
}

/** name the records behind a resolved list: the list, and its design unit's or Errand's primary record */
export function listRecords(list: NamedList): ReadRecord[] {
  return [list, ...(list.primary === null ? [] : [{ reference: list.primary.reference, saved: list.primary }])];
}

/** read, judge and plan once, without writing. a caller with its own transaction adds the writes and observations to
 * its own batch, and calls this again when `decisionWentStale` says so.
 * @param decision - what the command supplies
 * @returns the attempt, or the refusal of its reading or planning
 */
export async function attemptDecision<Entry, Records, Passed, Result>(
  decision: InboxDecision<Entry, Records, Passed, Result>): Promise<InboxOutcome<DecisionAttempt<Entry, Result>>> {
  const reading = await decision.read();
  if (reading.status === "refused") return reading;
  const { records, observed } = reading.result;
  const passed: Passed[] = [], left: LeftEntry<Entry>[] = [];
  for (const entry of decision.entries) {
    const verdict = await decision.judge(entry, records);
    if (verdict.status === "refused") left.push({ entry, refusal: verdict.refusal });
    else passed.push(verdict.result);
  }
  const stops = (): boolean => left.length > 0 && (decision.whenLeft === "write-nothing" || left.length === decision.entries.length);
  if (stops()) return { status: "ok", result: { left, planned: null } };
  const plan = await decision.plan(passed, records);
  if (plan.status === "refused") return plan;
  left.push(...plan.result.left ?? []);
  if (stops()) return { status: "ok", result: { left, planned: null } };
  const { result, writes } = plan.result;
  return { status: "ok", result: { left, planned: { result, writes, observations: observe([...observed, ...plan.result.observed ?? []]) } } };
}

/** decide whether a refused batch is worth another attempt: a record it observed or deletes has changed, or another
 * session created the project's own document that it was to create
 * @param refusal - the store's refusal
 * @param batch - the batch as it was sent, a transaction's own writes included
 */
export function decisionWentStale(refusal: StoreRefusal, batch: Pick<BatchInput, "writes"> & { observations?: readonly RecordObservation[] }): boolean {
  if (refusal.code !== "version-conflict") return false;
  const created = batch.writes.flatMap(({ reference, expected }) => expected === null && projectDocumentPath(reference.kind) !== null ? [reference.kind] : []);
  const deletes = batch.writes.filter(({ action }) => action === "remove");
  return refusal.records.some(record => created.includes(record.kind)
    || [...batch.observations ?? [], ...deletes].some(({ reference }) => sameReference(reference, record)));
}

/** refuse a decision whose last attempt went stale too. a direction document that kept changing is named, since it is what a
 * person goes back to. */
export function recordsKeptChanging(refusal: StoreRefusal): ReturnType<typeof failure> {
  const document = refusal.code === "version-conflict" ? refusal.records.map(({ kind }) => documentOfKind(kind)).find(each => each !== null) : undefined;
  return failure("version-conflict", document ? `${titleOfDocument(document)} kept changing: each of the ${DECISION_ATTEMPTS} attempts to write this request found it changed again. Nothing was written.`
    : `The records this request was decided from kept changing: all ${DECISION_ATTEMPTS} attempts to write it found them changed again. Nothing was written.`,
    "Run the same request again once the other sessions' writes have finished.", refusal);
}

/** decide and write, going again from fresh records while only the records around the entries changed
 * @param decision - what the command supplies
 * @param target - the store, and the write's provenance, which can name what the plan did
 * @returns the entries left and what was written, or the refusal that stopped the whole request
 */
export async function runDecision<Entry, Records, Passed, Result>(decision: InboxDecision<Entry, Records, Passed, Result>,
  target: { store: Store; provenance: (result: Result) => CallerProvenance }): Promise<InboxOutcome<SettledDecision<Entry, Result>>> {
  for (let attempt = 1; ; attempt += 1) {
    const attempted = await attemptDecision(decision);
    if (attempted.status === "refused") return attempted;
    const { left, planned } = attempted.result;
    if (planned === null) return { status: "ok", result: { left, written: null } };
    const { result } = planned;
    if (planned.writes.length === 0) return { status: "ok", result: { left, written: { result, batch: null } } };
    const batch: BatchInput = { writes: [...planned.writes], observations: [...planned.observations], provenance: target.provenance(result) };
    const written = await target.store.batch(batch);
    if (written.status === "ok") return { status: "ok", result: { left, written: { result, batch: written.result } } };
    if (!decisionWentStale(written.refusal, batch)) return { status: "refused", refusal: withProvenance(written.refusal) };
    if (attempt === DECISION_ATTEMPTS) return recordsKeptChanging(written.refusal);
  }
}

function observe(read: readonly ReadRecord[]): RecordObservation[] {
  const observations: RecordObservation[] = [];
  for (const { reference, saved } of read) {
    // before its first entry a document of the project's own has no generation to observe, and its first write expects no record
    if (saved === null && projectDocumentPath(reference.kind) !== null && reference.owner.type === "project" && reference.owner.uid === undefined) continue;
    // of two readings of one record the first is kept: if the second differs, the store finds the first out of date
    if (observations.some(prior => sameReference(prior.reference, reference))) continue;
    observations.push(...saved === null ? [{ reference, expected: null }] : observeRecords([saved]));
  }
  return observations;
}
