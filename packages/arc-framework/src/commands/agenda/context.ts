/** Handoff fields and freshness for work-unit context compilation, from SESSION-NOTES or, off the branch, the meta. */

import { resolvePlanningStage } from "../../lib/active/current-workflow-consistency.js";
import { resolveLoadSetManifest, type LoadSetSessionType } from "../../lib/load-set/projection.js";
import { readSessionNotesFields } from "../../lib/store/session-notes-fields.js";
import { parseLifecycleMetaContent } from "../../lib/store/lifecycle-meta-content.js";
import type { DerivedWorkUnitSubject } from "../../lib/locus/role-derivation.js";
import { familyOf, KIND_SHAPES, type FamilyId, type KindId } from "../../lib/store/catalog.js";
import type { HistoryEntry, Store } from "../../lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type OwnerIdentity, type RecordReference, type StateVersion } from "../../lib/store/identity.js";
import type { StoreRefusal } from "../../lib/store/refusal.js";
import type { AgendaCompileInput } from "./compile-input.js";
import { compileResumeReads, renderCheckoutHistory, selectedAgendaContext, type AgendaResumeReadContext } from "./reads.js";
import type { AgendaStep } from "./schema.js";

type Note = Extract<AgendaStep, { type: "note" }>;
type ResolvedContext = NonNullable<ReturnType<typeof selectedAgendaContext>>;

/**
 * The handoff fields one compile reads: SESSION-NOTES in the in-repo implementation, the meta off the branch, where
 * a meta recording no session context takes the checkout's history in its place.
 */
interface HandoffFields {
  metaContent: string | null;
  sessionType: string | null;
  sessionContextAbsent: boolean;
  freshness: () => Promise<Note | null>;
}

/** Context reads and metadata retained for orientation decisions. */
export interface AgendaResumeContext { steps: AgendaStep[]; metaContent: string | null; projectedMetaContent: string | null }
/** An effective session type and any ignored-override warning. */
export interface AgendaSessionType { sessionType: LoadSetSessionType | null; warning: Note | null }

/** Resolve the bounded override without changing lifecycle-determined phases. */
export function resolveAgendaSessionType(current: LoadSetSessionType | null, authored: string | null): AgendaSessionType {
  const value = authored?.trim().toLowerCase();
  if (value === undefined || value === "" || value === "[none]") return { sessionType: current, warning: null };
  if ((current === "planning" || current === "execution") && (value === "planning" || value === "execution")) {
    return { sessionType: value, warning: null };
  }
  return { sessionType: current, warning: { type: "note", surface: "session-type-override",
    text: `Ignored Session Type override '${authored}' over ${current ?? "an unresolved phase"}; only planning and execution may override each other.` } };
}

/** Read current session fields before compiling their effective context. */
export async function compileResumeContext(input: AgendaCompileInput): Promise<AgendaResumeContext> {
  const context = selectedAgendaContext(input);
  if (context === null) return { steps: [], metaContent: null, projectedMetaContent: null };
  const projectedMetaContent = await readProjectedMeta(input, context.metaPath);
  const fields = await readHandoffFields(input, context, projectedMetaContent);
  const { metaContent, sessionType: authored } = fields;
  const override = resolveAgendaSessionType(context.sessionType, authored);
  const effective = override.warning === null && authored !== null
    ? overriddenContext(input, override.sessionType, metaContent ?? "") : context;
  const steps = await compileResumeReads(input, effective);
  if (fields.sessionContextAbsent) {
    const meta = steps.findIndex(step => step.type === "read" && step.path === context.metaPath);
    steps.splice(meta < 0 ? steps.length : meta + 1, 0, await renderCheckoutHistory(input, "The work unit's meta records no session context."));
  }
  if (override.warning !== null) steps.push(override.warning);
  const lagging = laggingProjectedHandoff(metaContent, projectedMetaContent ?? await readProjectedForComparison(input, context.metaPath),
    context.metaPath);
  if (lagging !== null) steps.push(lagging);
  const freshness = await fields.freshness();
  if (freshness !== null) steps.push(freshness);
  return { steps, metaContent, projectedMetaContent };
}

/**
 * Name a projected meta whose handoff fields are not the saved handoff's: the agent reads the projected file, so it
 * would take an earlier handoff, and any blocker only the saved one records, as current. The note withholds proceed.
 */
function laggingProjectedHandoff(saved: string | null, projected: string | null, metaPath: string): Note | null {
  if (saved === null || projected === null || saved === projected) return null;
  if (handoffFieldsOf(saved) === handoffFieldsOf(projected)) return null;
  return { type: "note", surface: "mismatch", text: `The projected ${metaPath} does not hold the saved handoff's Session Context `
    + "and Next Action, so reading it would miss the current handoff. Run `arc status` to see why the projection lags, "
    + "bring it current, then run session init again." };
}

function handoffFieldsOf(content: string): string | null {
  const parsed = parseLifecycleMetaContent(content);
  return parsed.success ? JSON.stringify([(parsed.data.sessionContext ?? "").trim(), (parsed.data.nextAction ?? "").trim()]) : null;
}

/** A resume without `--next` reads no projected meta for its context, yet the agent still reads the file it compares. */
async function readProjectedForComparison(input: AgendaCompileInput, path: string): Promise<string | null> {
  if (input.entry.store?.capabilities.stateOffBranch !== true || !await input.read.exists(path)) return null;
  return input.read.read(path).catch(() => null);
}

async function readProjectedMeta(input: AgendaCompileInput, path: string): Promise<string | null> {
  if (input.entry.store?.capabilities.stateOffBranch !== true) return optionalContent(input, path);
  if (!input.signals.next || !await input.read.exists(path)) return null;
  // Without readable projected meta, the saved meta still supplies context and automatic proceed stays disabled.
  return input.read.read(path).catch(() => null);
}

async function readHandoffFields(input: AgendaCompileInput, context: ResolvedContext, projectedMetaContent: string | null): Promise<HandoffFields> {
  const store = input.entry.store;
  if (store?.capabilities.stateOffBranch !== true) {
    const notesPath = context.loadSet.entries.find(entry => isDocument(entry.path, "SESSION-NOTES.md"))?.path;
    const notes = readSessionNotesFields(await optionalContent(input, notesPath) ?? "");
    return { metaContent: projectedMetaContent, sessionType: notes.sessionType, sessionContextAbsent: false,
      freshness: () => compileHandoffFreshness(input, notes.commitAtHandoff, context.metaPath) };
  }
  const subject = enteringWorkUnit(input);
  const empty = { metaContent: null, sessionType: null, sessionContextAbsent: false };
  if (subject === null) return { ...empty, freshness: () => Promise.resolve(null) };
  const reference = recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: subject.key, uid: subject.uid }));
  const read = await store.read({ reference });
  if (read.status === "refused") return { ...empty, freshness: () => Promise.resolve(unavailableFreshness(read.refusal)) };
  const record = read.result;
  const parsed = parseLifecycleMetaContent(record.content);
  const meta = parsed.success ? parsed.data : null;
  return { metaContent: record.content, sessionType: meta?.sessionType ?? null,
    sessionContextAbsent: meta !== null && (meta.sessionContext ?? "").trim() === "",
    freshness: () => compileStateFreshness(store, meta?.stateAtHandoff ?? null, record.reference, meta?.cohort ?? null) };
}

function enteringWorkUnit(input: AgendaCompileInput): DerivedWorkUnitSubject | null {
  const frame = input.envelope.derivedLocusState;
  const subject = frame.ok && frame.value.entering.kind === "selected" ? frame.value.entering.row.subject : null;
  return subject?.kind === "work-unit" ? subject : null;
}

function overriddenContext(input: AgendaCompileInput, sessionType: LoadSetSessionType | null, meta: string): AgendaResumeReadContext | null {
  const context = selectedAgendaContext(input);
  const frame = input.envelope.derivedLocusState;
  if (context === null || !frame.ok || frame.value.entering.kind !== "selected") return null;
  const subject = frame.value.entering.row.subject;
  const workingMemoryPath = context.loadSet.entries.find(entry => isDocument(entry.path, "WORKING-MEMORY.md"))?.path;
  const workUnitStage = sessionType === "execution"
    ? context.taskCursor?.status === "no-open-task" ? "verification-closeout" : "task-work" : null;
  const parsedMeta = parseLifecycleMetaContent(meta);
  return { sessionType, workflow: sessionType === "planning" ? "planning"
    : workUnitStage === "verification-closeout" ? "verify-work-unit" : "process-task-loop",
  loadSet: resolveLoadSetManifest({ identity: input.envelope.identity.identity,
    activeWorkUnit: subject?.kind === "work-unit" ? subject.key : null,
    metaPath: context.metaPath, sessionType, taskListPath: context.taskListPath,
    planningStage: resolvePlanningStage(parsedMeta.success ? parsedMeta.data.currentWorkflow : null, sessionType),
    workUnitStage, workingMemoryPath, cohortDocPath: context.cohortDocPath,
    stateOffBranch: !context.loadSet.entries.some(entry => isDocument(entry.path, "SESSION-NOTES.md")),
  }) };
}

/** Read only the entering work unit's baseline for readiness on another target. */
export async function compileCheckoutFreshness(input: AgendaCompileInput): Promise<Note | null> {
  const frame = input.envelope.derivedLocusState;
  if (!frame.ok || frame.value.entering.kind !== "selected" || frame.value.entering.row.kind !== "work-unit") return null;
  const context = selectedAgendaContext(input);
  if (context === null) return null;
  return (await readHandoffFields(input, context, null)).freshness();
}

type FreshnessStore = Pick<Store, "version" | "changes" | "list" | "read">;

/** The families whose records an owner of this type holds. */
function ownedFamilies(type: "work-item" | "cohort"): FamilyId[] {
  return [...new Set((Object.keys(KIND_SHAPES) as KindId[]).filter(kind => KIND_SHAPES[kind].owner === type).map(familyOf))];
}

/**
 * Compare the meta's recorded handoff state with the store's current version, listing each change since to the
 * entering work unit's own records and its cohort's.
 *
 * The handoff write that recorded the baseline lands after it, so it is not a change since the handoff. Other units'
 * records, other cohorts' and personal records are not this unit's state, so the comparison never reads them.
 * @param store - The off-branch store the meta lives in.
 * @param baseline - The meta's `State at Handoff`.
 * @param metaReference - The entering work unit's exact meta reference.
 * @param cohort - The meta's `Cohort` path, whose last segment names the unit's own cohort.
 * @returns A freshness note, or nothing when no change to the unit's records landed since the handoff.
 */
export async function compileStateFreshness(store: FreshnessStore, baseline: StateVersion | null,
  metaReference: RecordReference, cohort: string | null): Promise<Note | null> {
  const note = (text: string): Note => ({ type: "note", surface: "freshness-gap", text });
  if (baseline === null) return note("There is no handoff baseline for this session.");
  const current = await store.version();
  if (current.status === "refused") return unavailableFreshness(current.refusal);
  if (current.result === baseline) return null;
  const owners = await unitOwners(store, metaReference.owner, cohort, current.result);
  if (!Array.isArray(owners)) return owners;
  const references = await unitReferences(store, owners, [baseline, current.result]);
  if (!Array.isArray(references)) return references;
  const changes = await store.changes({ from: baseline, to: current.result, references });
  if (changes.status === "refused") return unavailableFreshness(changes.refusal);
  const handoff = findBaselineWrite(changes.result, baseline, metaReference);
  const since = changes.result.filter(entry => entry !== handoff);
  if (since.length === 0) return null;
  const metaChanged = since.some(entry => isEnteringMeta(entry, metaReference));
  return note(`State changes since handoff ${baseline}:\n${since.map(describeChange).join("\n")}\nMeta changed: ${metaChanged ? "yes" : "no"}.`);
}

/**
 * The unit's own owner and, when its meta names one, the exact owner of the cohort the comparison's end holds.
 *
 * A read by name at a saved version selects every archived quarter, so the current read supplies a candidate UID
 * and a read bound to that UID confirms it at the comparison's end. The name is read at the end only when the
 * current state holds no such cohort or the end does not hold the current one.
 */
async function unitOwners(store: FreshnessStore, unit: OwnerIdentity, cohort: string | null,
  current: StateVersion): Promise<OwnerIdentity[] | Note> {
  const name = cohort?.split("/").at(-1);
  if (name === undefined) return [unit];
  const reference = recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name }));
  const live = await store.read({ reference });
  if (live.status === "ok") {
    const bound = await store.read({ reference: live.result.reference, asOf: current });
    if (bound.status === "ok") return [unit, bound.result.reference.owner];
  } else if (live.refusal.code !== "not-found") return unavailableFreshness(live.refusal);
  const atEnd = await store.read({ reference, asOf: current });
  if (atEnd.status === "ok") return [unit, atEnd.result.reference.owner];
  return atEnd.refusal.code === "not-found" ? [unit] : unavailableFreshness(atEnd.refusal);
}

/**
 * List the owners' records at both ends of the window, so a record either end holds is compared.
 *
 * A record created and removed between the two ends is in neither listing, so the note does not report it.
 */
async function unitReferences(store: FreshnessStore, owners: readonly OwnerIdentity[],
  states: readonly StateVersion[]): Promise<RecordReference[] | Note> {
  const listings = states.flatMap(asOf => owners.flatMap(owner => owner.type === "work-item" || owner.type === "cohort"
    ? ownedFamilies(owner.type).map(family => ({ family, owner, asOf })) : []));
  const references: RecordReference[] = [];
  for (const input of listings) {
    const listing = await store.list(input);
    if (listing.status === "refused") return unavailableFreshness(listing.refusal);
    if (listing.result.status === "unreadable") return unavailableFreshness(listing.result);
    if (listing.result.status === "absent") continue;
    if (listing.result.missed) return unavailableFreshness(missedListing(listing.result.diagnostics));
    for (const { reference } of listing.result.records) {
      if (!references.some(known => sameReference(known, reference))) references.push(reference);
    }
  }
  return references;
}

function missedListing(diagnostics: readonly Pick<StoreRefusal, "condition" | "remedy">[]): Pick<StoreRefusal, "condition" | "remedy"> {
  const [first] = diagnostics;
  return first ?? { condition: "The work unit's record listing missed records.", remedy: { text: "Repair the work unit's records, then retry." } };
}

function findBaselineWrite(entries: HistoryEntry[], baseline: StateVersion, metaReference: RecordReference): HistoryEntry | null {
  for (const entry of entries) {
    if (!isEnteringMeta(entry, metaReference) || entry.content === null || !("verb" in entry.provenance) || entry.provenance.verb !== "handoff-write") continue;
    const parsed = parseLifecycleMetaContent(entry.content);
    if (parsed.success && parsed.data.stateAtHandoff === baseline) return entry;
  }
  return null;
}

function isEnteringMeta(entry: HistoryEntry, metaReference: RecordReference): boolean {
  return entry.reference.kind === "work-item/meta" && sameReference(entry.reference, metaReference);
}

function unavailableFreshness(refusal: Pick<StoreRefusal, "condition" | "remedy">): Note {
  return { type: "note", surface: "freshness-gap",
    text: `Freshness cannot be compared. ${refusal.condition}\n${refusal.remedy.text}` };
}

function describeChange(entry: HistoryEntry): string {
  const { kind, owner, key } = entry.reference;
  const by = "verb" in entry.provenance ? ` by ${entry.provenance.verb}` : "";
  return `${kind} ${owner.name}${key === undefined ? "" : ` ${typeof key === "string" ? key : JSON.stringify(key)}`}${entry.version === null ? " (removed)" : ""}${by}`;
}

/** Compare a recorded handoff with the checkout's current commit and history. */
export async function compileHandoffFreshness(input: AgendaCompileInput, baseline: string | null, metaPath: string): Promise<Note | null> {
  const note = (text: string): Note => ({ type: "note", surface: "freshness-gap", text });
  if (baseline === null) return note("There is no handoff baseline for this session.");
  let resolved: string;
  try { resolved = (await input.read.git(["rev-parse", "--verify", "--end-of-options", `${baseline}^{commit}`])).trim(); }
  catch { return note(`The handoff baseline '${baseline}' is unreachable; freshness cannot be compared.`); }
  const frame = input.envelope.derivedLocusState;
  if (frame.ok && frame.value.entering.kind === "selected" && resolved === frame.value.entering.row.checkout.head) return null;
  const commits = await input.read.git(["log", "--oneline", `${resolved}..HEAD`]);
  const changed = await input.read.git(["log", "--format=", "--name-only", `${resolved}..HEAD`, "--", metaPath]);
  return note(`Commits since handoff ${baseline}:\n${commits.trim()}\nMeta changed: ${changed.trim() === "" ? "no" : "yes"}.`);
}

async function optionalContent(input: AgendaCompileInput, path: string | undefined): Promise<string | null> {
  return path !== undefined && await input.read.exists(path) ? input.read.read(path) : null;
}

function isDocument(path: string, name: string): boolean {
  return path.replaceAll("\\", "/").endsWith(`/${name}`);
}
