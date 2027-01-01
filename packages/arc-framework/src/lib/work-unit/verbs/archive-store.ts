/** Atomic work-unit and cohort closeout over backend-assigned archive coordinates. */

import { posix } from "node:path";
import { formatPushDestination, type PushResult, type SyncState } from "../../store/sync.js";
import { projectPull } from "../../store/operational-sync-bindings.js";
import { displayRemoteAddress } from "../../store/remote-address.js";
import { formatPersonalHeld } from "../../store/personal-report.js";
import { personalVisibility } from "../../store/personal-visibility.js";
import type { Store } from "../../store/contract.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../kernel/index.js";
import { ParsedMetaRecordSchema } from "../../active/meta-schema.js";
import type { OwnerIdentity, RecordReference } from "../../store/identity.js";
import type { WritePlacement } from "../../store/placement.js";
import { OwnerIdentitySchema, recordReferences, sameReference } from "../../store/identity.js";
import { identityKey, type LifecycleEntry } from "../../store/lifecycle-index.js";
import { readWorkUnit, recordPut, workUnitMetaPath, batchLifecycleWrites } from "../../store/lifecycle-write.js";
import { observeRecords } from "../../store/record-observations.js";
import { completedCohortPath } from "../../store/lifecycle-record-path.js";
import { readLifecycleView } from "../../store/lifecycle-view.js";
import { requireCompleteInventory } from "../../store/lifecycle-storage.js";
import { writeMetaSessionContext, writeMetaStateAtHandoff, writeMetaCommitAtHandoff, writeMetaSessionType, writeMetaPrUrl,
  writeMetaCompleted } from "../../store/kinds/meta/writers.js";
import { archivePrUrlWarnings, resolveArchiveFinalizeFacts } from "./archive-finalize.js";
import type { Mutation, RecordObservation } from "../../store/write.js";
import type { StoreRecord } from "../../store/read.js";
import type { StoreRefusal, StoreResult, Remedy } from "../../store/refusal.js";
import type { CallerProvenance } from "../../store/links.js";
import type { TransitionOutcome } from "../lifecycle-executor.js";
import { executeTransition } from "../lifecycle-executor.js";
import { revalidateLifecycleRecords } from "../prepared-lifecycle-write.js";
import { observeOpenCohorts, observeCohortHoldings, describeCohortHoldings, cohortDocumentParent,
  type CohortEvidence, type CohortHoldingCandidate, type CohortHolding } from "../../store/kinds/cohort/check-support.js";
import { archiveRetry } from "../../store/kinds/meta/lifecycle-rules.js";
import { consumePull, pullOutcomeNotices, renderExplained } from "../../store/pull-consumption.js";
import { memberCohortReadRefusal } from "../../store/cohort-membership-refusal.js";
import { followLanding } from "../../direction/after-landing.js";
import { describeDocument, DIRECTION_KINDS, documentNamed, titleOfDocument, type DirectionName } from "../../inbox/direction-name.js";
import { familyOf } from "../../store/catalog.js";
import type { UnitListing } from "../../direction/delivered.js";
import type { ArchiveContext, ArchiveParams, ArchiveResult } from "./archive.js";
import { unlandedArchive } from "./archive-landing.js";

const EDIT_PR_URL = "arc edit <path>";
const SAVE_PR_URL = "run `arc save`";

/** Close session context and every newly completed cohort in the transition's single batch. */
export async function runStoreArchive(ctx: ArchiveContext & { executor: ArchiveContext["executor"] & { store: Store } }, params: ArchiveParams): Promise<ArchiveResult> {
  const { store } = ctx.executor;
  const read = await readWorkUnit(store, params.name, params.owner);
  if (read.status === "refused") return { status: "rejected", reason: read.refusal.condition, refusal: read.refusal };
  const primary = read.result, parsed = ParsedMetaRecordSchema.safeParse(primary.fields);
  if (!parsed.success) {
    const reason = `Metadata fields for \`${params.name}\` could not be read.`;
    return { status: "rejected", reason, refusal: { code: "record-malformed", class: "recoverable",
      reference: primary.reference, rule: "lifecycle.archive-fields", condition: reason,
      remedy: { text: `Repair the design unit's metadata fields, then ${archiveRetry(primary.reference)}.` } } };
  }
  const meta = parsed.data;
  if (primary.placement?.kind === "completed" && meta.state === "Shipped" && meta.currentWorkflow === null) {
    return settleStoredArchive(ctx.executor.cwd, store, primary, completedOutcome(), meta.prUrl, ctx);
  }
  const date = ctx.clock(), quarter = ArchiveQuarterSchema.parse(`${date.getFullYear()}-q${Math.floor(date.getMonth() / 3) + 1}`);
  const inventory = await readArchiveInventory(ctx.executor.cwd, store, primary);
  if (inventory.status === "rejected") return inventory;
  const unlanded = params.confirmLanding === true ? await unlandedArchive(store, primary, meta.state, inventory.entries) : null;
  if (unlanded !== null) return { status: "rejected", ...unlanded };
  const prospective = archiveMemberCandidates(inventory.entries, primary.reference);
  const cohorts = await prepareArchiveCohorts(store, primary, prospective, quarter);
  if (cohorts.status === "rejected") return cohorts;
  const { writes } = cohorts;
  const facts = resolveArchiveFinalizeFacts(params, () => date);
  const cleared = writeMetaSessionType(writeMetaCommitAtHandoff(writeMetaStateAtHandoff(writeMetaSessionContext(primary.content, null), null), null), null);
  const content = writeMetaCompleted(writeMetaPrUrl(cleared, facts.prUrl), facts.completed);
  const outcome = await executeTransition(ctx.executor, { verb: "archive", slug: params.name, inputs: {
    suggestion: params.suggestion, storeTransition: { primary, content, placement: { kind: "completed", quarter }, additionalWrites: writes, preparedRecords: cohorts.records,
      provenance: { ...archiveProvenance(primary, cohorts.completed), archiveInventory: true, ...formerOperand(params, primary) },
      observations: [...observeRecords(cohorts.completed), ...cohorts.holders] },
  } });
  if (outcome.status !== "ok") return { status: "rejected", reason: outcome.message,
    ...("refusal" in outcome && outcome.refusal !== undefined ? { refusal: outcome.refusal } : {}),
    ...("remedy" in outcome && outcome.remedy !== undefined ? { remedy: outcome.remedy } : {}) };
  return settleStoredArchive(ctx.executor.cwd, store, primary, outcome, facts.prUrl, ctx);
}

/** the complete inventory an archive writes from, with its subject in it */
async function readArchiveInventory(checkoutRoot: string, store: Store, primary: StoreRecord): Promise<
  { status: "ready"; entries: readonly LifecycleEntry[] } | Extract<ArchiveResult, { status: "rejected" }>> {
  const view = await readLifecycleView(checkoutRoot, store);
  if (view.status === "refused") return { status: "rejected", reason: view.refusal.condition, refusal: view.refusal };
  try { requireCompleteInventory(store, view.result.listing); }
  catch (error) { return { status: "rejected", reason: String(error) }; }
  if (!view.result.entries.some(entry => sameReference(entry.reference, primary.reference))) {
    return { status: "rejected", reason: "The archive subject is absent from complete lifecycle inventory." };
  }
  return { status: "ready", entries: view.result.entries };
}

// Settlement notices become archive warnings or accompany a rejection after the archive persisted.
async function settleStoredArchive(checkoutRoot: string, store: Store, primary: StoreRecord,
  outcome: Extract<TransitionOutcome, { status: "ok" }>, prUrl: string | null, { identity, personalVisibilityRequest }: Pick<ArchiveContext, "identity" | "personalVisibilityRequest">): Promise<ArchiveResult> {
  const settlement: ArchiveSettlement = { identity, notices: [], visibility: personalVisibility(personalVisibilityRequest) };
  const result = await settleStoredArchiveSteps(checkoutRoot, store, primary, outcome, settlement);
  if (result.status !== "rejected") return result;
  const reported = [...archivePrUrlWarnings(prUrl, SAVE_PR_URL, EDIT_PR_URL), ...noticesOf(settlement), ...settlement.published ? [settlement.published] : []];
  return reported.length ? { ...result, reason: `${result.reason} Also reported: ${reported.join(" ")}` } : result;
}

/** what settling an archive has to say. `held` is what the last push said of the person's own records that wait for an answer, since
 * a later push can hold more of them. */
interface ArchiveSettlement { identity: string | undefined; notices: string[]; held?: string; published?: string; visibility: ReturnType<typeof personalVisibility> }

function noticesOf({ held, notices }: ArchiveSettlement): string[] { return [...held === undefined ? [] : [held], ...notices]; }

async function settleStoredArchiveSteps(checkoutRoot: string, store: Store, primary: StoreRecord, outcome: Extract<TransitionOutcome, { status: "ok" }>,
  settlement: ArchiveSettlement): Promise<ArchiveResult> {
  const retry = retryOperand(primary.reference.owner);
  try {
    const publication = await publishArchive(store, retry, settlement);
    if (publication !== undefined) return publication;
    for (;;) {
      const plan = await prepareStoredCloseout(checkoutRoot, store, primary);
      if (plan.status === "rejected") return plan;
      if (plan.writes.length === 0) {
        await settleDirection(store, plan.units, plan.primary.reference.owner, retry, settlement);
        return await reportStoredArchive(checkoutRoot, store, plan.primary, outcome,
          cohortReferencesFor(plan.cohort), [...archivePrUrlWarnings(plan.prUrl, SAVE_PR_URL, EDIT_PR_URL), ...noticesOf(settlement), ...plan.notices], settlement.published);
      }
      const closeout = await publishCohortCloseout(store, retry, plan, settlement);
      if (closeout !== undefined) return closeout;
    }
  } catch (error) { return persistedFailure(retry, error instanceof Error ? error.message : String(error)); }
}

/** remove delivered entries that name the landed unit from both orders, and publish both at once. the archive is
 * stored and published by now, so whatever fails here is told beside it. */
async function settleDirection(store: Store, units: UnitListing, landed: OwnerIdentity, retry: string, settlement: ArchiveSettlement): Promise<void> {
  const { notices, changed } = await followLanding(units, landed, { store, identity: settlement.identity });
  settlement.notices.push(...notices);
  if (changed.length === 0) return;
  const again: ArchiveSettlement = { ...settlement, notices: [] };
  again.notices.push(...await publishDocuments(store, again, changed, retry));
  settlement.published = again.published;
  settlement.held = again.held;
  // the second push can repeat what the first one said
  settlement.notices.push(...again.notices.filter(notice => !settlement.notices.includes(notice)));
}

/** push once for every document that a landing changed, and say which of them were not sent. a person's own that waits for an
 * answer, or that they keep in this clone, is no failure. */
async function publishDocuments(store: Store, settlement: ArchiveSettlement, changed: readonly DirectionName[], retry: string): Promise<string[]> {
  const missed = new Map<string, DirectionName[]>(), miss = (document: DirectionName, { reason, remedy }: PublicationFailure): void => {
    const why = `${reason} ${remedy?.text ?? "Repair the reported condition."}`;
    missed.set(why, [...missed.get(why) ?? [], document]);
  };
  try {
    const synced = await pushState(store, settlement);
    for (const document of changed) {
      const failure = judgePush(synced, families => families.includes(familyOf(DIRECTION_KINDS[documentNamed(document)])));
      if (failure !== undefined) miss(document, failure);
    }
    if (missed.size === 0) settlement.notices.push(...unfinishedMoves(synced));
  } catch (error) { for (const document of changed) miss(document, { reason: error instanceof Error ? error.message : String(error) }); }
  return [...missed].map(([why, documents]) => {
    const named = documents.map(documentNamed).map((document, index) => index === 0 ? titleOfDocument(document) : describeDocument(document)).join(" and ");
    return displayRemoteAddress(`${named} ${documents.length === 1 ? "was" : "were"} updated, but the change is not published yet. ${why} Then retry the archive to publish it: \`arc archive ${retry}\`.`).replace(/\s+/gu, " ");
  });
}

async function prepareStoredCloseout(checkoutRoot: string, store: Store, primary: StoreRecord): Promise<
  { status: "ready"; primary: StoreRecord; cohort: string | null; prUrl: string | null; units: UnitListing } & PreparedArchiveCohorts | Extract<ArchiveResult, { status: "rejected" }>> {
  const retry = retryOperand(primary.reference.owner);
  const current = await store.read({ reference: primary.reference });
  if (current.status === "refused") return reportFailure(retry, current.refusal);
  const meta = ParsedMetaRecordSchema.parse(current.result.fields), placement = current.result.placement;
  if (placement?.kind !== "completed") throw new Error("The persisted archive no longer has completed placement.");
  const view = await readLifecycleView(checkoutRoot, store);
  if (view.status === "refused") return reportFailure(retry, view.refusal);
  requireCompleteInventory(store, view.result.listing);
  const cohorts = await prepareArchiveCohorts(store, current.result, archiveMemberCandidates(view.result.entries), placement.quarter, false);
  return cohorts.status === "rejected" ? persistedFailure(retry, cohorts.reason, cohorts.remedy, cohorts.refusal)
    : { ...cohorts, primary: current.result, cohort: meta.cohort, prUrl: meta.prUrl, units: view.result };
}

type ArchiveMemberCandidate = CohortHoldingCandidate & Pick<LifecycleEntry, "version">;

function archiveMemberCandidates(entries: readonly LifecycleEntry[], completing?: RecordReference): ArchiveMemberCandidate[] {
  const candidates: ArchiveMemberCandidate[] = [];
  for (const entry of entries) {
    const completes = completing !== undefined && sameReference(entry.reference, completing);
    if (completes || entry.location === "completed" || entry.fields.cohort === null) continue;
    candidates.push({ reference: entry.reference, field: "cohort", path: entry.fields.cohort, completed: false, version: entry.version });
  }
  return candidates;
}

async function publishCohortCloseout(store: Store, retry: string, cohorts: PreparedArchiveCohorts & { primary: StoreRecord },
  settlement: ArchiveSettlement): Promise<Extract<ArchiveResult, { status: "rejected" }> | undefined> {
  if (cohorts.writes.length === 0) return undefined;
  const valid = await revalidateLifecycleRecords(store, cohorts.records);
  if (valid.status === "refused") return reportFailure(retry, valid.refusal);
  const closed = await batchLifecycleWrites(store, cohorts.writes, archiveProvenance(cohorts.primary, cohorts.completed),
    [...observeRecords([cohorts.primary, ...cohorts.completed]), ...cohorts.holders]);
  return closed.status === "refused" ? reportFailure(retry, closed.refusal) : publishArchive(store, retry, settlement);
}

/** A former slug the archive was given, which admission requires to select the archived generation still. */
function formerOperand(params: ArchiveParams, primary: StoreRecord): Pick<CallerProvenance, "archiveOperand"> {
  return params.operand === undefined || params.operand === primary.reference.owner.name ? {} : { archiveOperand: SlugSchema.parse(params.operand) };
}

function archiveProvenance(primary: StoreRecord, completed: readonly StoreRecord[]): CallerProvenance {
  return { verb: "archive", lifecycleAction: "archive", ...(completed.length === 0 ? {} : {
    cohortCloseout: { member: primary.reference, cohorts: completed.map(cohort => cohort.reference) },
  }) };
}

async function publishArchive(store: Store, retry: string, settlement: ArchiveSettlement): Promise<Extract<ArchiveResult, { status: "rejected" }> | undefined> {
  const failure = await publishState(store, settlement, archiveFamilies);
  return failure === undefined ? undefined : persistedFailure(retry, failure.reason, failure.remedy, failure.refusal);
}

/** why stored state was not published */
interface PublicationFailure { reason: string; remedy?: Remedy; refusal?: StoreRefusal }

/** push once, keeping what the push reported for the archive's result
 * @param concerns - whether the push is made for one of these families, so that their failure counts
 */
async function publishState(store: Store, settlement: ArchiveSettlement, concerns: (families: readonly string[]) => boolean): Promise<PublicationFailure | undefined> {
  const synced = await pushState(store, settlement), failure = judgePush(synced, concerns);
  if (failure === undefined) settlement.notices.push(...unfinishedMoves(synced));
  return failure;
}

/** push once, and keep what the push reported whatever it was made for */
async function pushState(store: Store, settlement: ArchiveSettlement): Promise<StoreResult<PushResult>> {
  const synced = await store.push();
  if (synced.status === "refused") return synced;
  const { destination, personalHeld, pulls } = synced.result;
  if (personalHeld?.reason === "unanswered") settlement.held = formatPersonalHeld(personalHeld, await settlement.visibility(personalHeld.address));
  if (destination?.address) settlement.published = `State pushed to ${formatPushDestination(destination)}.`;
  settlement.notices.push(...pullOutcomeNotices(pulls).map(displayRemoteAddress));
  return synced;
}

/** why a push did not send the families that it is judged for */
function judgePush(synced: StoreResult<PushResult>, concerns: (families: readonly string[]) => boolean): PublicationFailure | undefined {
  if (synced.status === "refused") return { reason: synced.refusal.condition, remedy: synced.refusal.remedy, refusal: synced.refusal };
  return publicationHold(synced.result, concerns) ?? publicationFailure(synced.result, concerns);
}

function unfinishedMoves(synced: StoreResult<PushResult>): string[] {
  return synced.status === "refused" ? [] : synced.result.states.flatMap(state => state.status === "move-unfinished" ? [renderExplained([state.condition], state.remedy)] : []);
}

function publicationFailure(result: PushResult, concerns: (families: readonly string[]) => boolean): PublicationFailure | undefined {
  const prefix = failedPushPrefix(result);
  for (const publication of result.publishes) {
    if (!concerns(publication.families)) continue;
    if (publication.status === "failed") return { reason: prefix + publication.failure.condition, remedy: publication.failure.remedy };
    if ("condition" in publication) return { reason: prefix + publication.condition, remedy: publication.remedy };
  }
  return undefined;
}

function failedPushPrefix({ destination }: PushResult): string {
  return destination ? `State push to ${destination.remote} failed: ` : "";
}

function archiveFamilies(families: readonly string[]): boolean { return families.includes("work-item") || families.includes("cohort"); }

function publicationHold(result: PushResult, concerns: (families: readonly string[]) => boolean): PublicationFailure | undefined {
  for (const pull of result.pulls) {
    if (pull.status === "failed" && pull.role !== "read") return { reason: failedPushPrefix(result) + pull.failure.condition, remedy: pull.failure.remedy };
  }
  const state = result.states.find((entry) => entry.status === "no-identity" && concerns(entry.families));
  if (state?.status === "no-identity") return { reason: "Archive publication lacks its required identity.", remedy: state.remedy };
  for (const stopped of result.states) {
    if (stopped.status === "no-remote" || stopped.status === "no-identity") continue;
    if (stopped.status === "move-unfinished" && allowsArchiveCleanupAdvisory(result)) continue;
    return stoppedStateFailure(stopped, result);
  }
  return undefined;
}

function stoppedStateFailure(stopped: Exclude<SyncState, { status: "no-remote" }>, result: PushResult): PublicationFailure {
  const question = stopped.status === "designation-needed" ? consumePull(projectPull(result)).designationNotice : undefined;
  return question ? { reason: question } : { reason: "condition" in stopped ? stopped.condition
    : "Archive publication requires the reported remote setting to be repaired.", remedy: stopped.remedy };
}

/** Cleanup is advisory when no remote is used or archive publication is reported separately. */
function allowsArchiveCleanupAdvisory(result: PushResult): boolean {
  return result.states.some(state => state.status === "no-remote")
    || result.publishes.some(publication => archiveFamilies(publication.families));
}

/** The retry selects the archived generation by its UID, since a live unit that formerly held its slug outranks it there. */
function retryOperand(owner: OwnerIdentity): string {
  return owner.type !== "person" && owner.uid !== undefined ? owner.uid : owner.name;
}

function persistedFailure(retry: string, reason: string, remedy?: Remedy, refusal?: StoreRefusal): Extract<ArchiveResult, { status: "rejected" }> {
  return { status: "rejected", persisted: true, reason: displayRemoteAddress(`Archive persisted; completion is pending: ${reason}`),
    ...(refusal === undefined ? {} : { refusal }),
    remedy: { text: `${displayRemoteAddress(remedy?.text ?? "Repair the reported condition.")} Retry archive to settle publication and closeout.`, argv: ["arc", "archive", retry] } };
}

async function reportStoredArchive(checkoutRoot: string, store: Store, primary: StoreRecord, outcome: Extract<TransitionOutcome, { status: "ok" }>,
  cohortReferences: readonly RecordReference[], notices: readonly string[], published?: string): Promise<ArchiveResult> {
  const placement = primary.placement;
  if (placement?.kind !== "completed" || !("sequence" in placement)) throw new Error("Archive result lacks its backend-assigned sequence");
  const paths: (string | null)[] = [];
  for (const reference of cohortReferences) {
    const cohort = await attributedCloseout(store, primary.reference, reference);
    if (cohort.status === "refused") return reportFailure(retryOperand(primary.reference.owner), cohort.refusal);
    paths.push(cohort.result);
  }
  const metaPath = await workUnitMetaPath(checkoutRoot, primary);
  return { status: "archived", outcome, metaPath, destination: { quarter: placement.quarter, sequence: placement.sequence, toDir: posix.dirname(metaPath) },
    cohortSwept: paths[0] ?? null, nestedParentSwept: paths[1] ?? null, warnings: [...notices], ...(published ? { published } : {}) };
}

async function attributedCloseout(store: Store, member: RecordReference, reference: RecordReference): Promise<StoreResult<string | null>> {
  const cohort = await store.read({ reference });
  if (cohort.status === "refused") return cohort;
  const record = cohort.result;
  if (record.placement?.kind !== "completed") return { status: "ok", result: null };
  const history = await store.history({ reference: record.reference });
  if (history.status === "refused") return history;
  for (const { provenance } of history.result) {
    if (!("verb" in provenance)) continue;
    if (provenance.verb === "cohort-close") break;
    const closeout = provenance.cohortCloseout;
    if (closeout?.cohorts.some(closed => sameReference(closed, record.reference))) {
      return { status: "ok", result: sameReference(closeout.member, member) ? completedCohortPath(record) : null };
    }
  }
  return { status: "ok", result: null };
}

/**
 * The writes and evidence of one cohort closeout: the records revalidated before the batch, the cohorts it completes,
 * and every record holding a cohort on the member's path, each observed so the batch refuses if one changes.
 */
interface PreparedArchiveCohorts {
  status: "ready"; writes: Mutation[]; records: StoreRecord[]; completed: StoreRecord[]; holders: RecordObservation[]; notices: string[];
}

async function prepareArchiveCohorts(store: Store, member: StoreRecord, prospective: readonly ArchiveMemberCandidate[],
  quarter: Extract<WritePlacement, { kind: "completed" }>["quarter"], protectOpen = true): Promise<
  PreparedArchiveCohorts | Extract<ArchiveResult, { status: "rejected" }>> {
  const cohort = ParsedMetaRecordSchema.parse(member.fields).cohort;
  const cohortPaths = cohort === null ? [] : [cohort, ...(cohort.includes("/") ? [cohort.split("/")[0] ?? ""] : [])];
  if (cohortPaths.length === 0) return { status: "ready", writes: [], records: [], completed: [], holders: [], notices: [] };
  const open = await observeOpenCohorts(store);
  if (open.status !== "known") return { status: "rejected", reason: open.status === "unavailable" ? open.condition : "Open cohort inventory is unavailable.",
    remedy: { text: "Repair the cohort inventory, then retry archive." } };
  return prepareObservedCohorts(store, cohortPaths, { member, prospective, quarter, protectOpen, open: open.value });
}

interface ArchiveCohortSnapshot {
  member: StoreRecord;
  prospective: readonly ArchiveMemberCandidate[]; quarter: Extract<WritePlacement, { kind: "completed" }>["quarter"];
  protectOpen: boolean; open: readonly CohortEvidence[];
}

async function prepareObservedCohorts(store: Store, cohortPaths: readonly string[], snapshot: ArchiveCohortSnapshot): Promise<
  PreparedArchiveCohorts | Extract<ArchiveResult, { status: "rejected" }>> {
  const writes: Mutation[] = [], records: StoreRecord[] = [], holders: RecordObservation[] = [], notices: string[] = [];
  const completing = new Set<string>();
  for (const path of cohortPaths) {
    const reference = recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: path.split("/").at(-1) }));
    const cohort = await store.read({ reference });
    if (cohort.status === "refused") {
      const refusal = memberCohortReadRefusal(snapshot.member, cohort.refusal);
      return { status: "rejected", reason: refusal.condition, refusal };
    }
    if (cohort.result.placement?.kind === "completed") continue;
    const held = await observeArchiveHoldings(store, cohort.result.reference, snapshot, completing);
    if (held.status === "rejected") return held;
    records.push(...held.children);
    holders.push(...held.holders);
    const closing = held.holdings.length === 0;
    if (closing) completing.add(identityKey(cohort.result.reference.owner));
    if (!snapshot.protectOpen && !closing) {
      notices.push(...formerHoldingNotices(held.holdings, cohort.result));
      continue;
    }
    records.push(cohort.result);
    writes.push(recordPut(cohort.result, closing ? { placement: { kind: "completed", quarter: snapshot.quarter } } : {}));
  }
  return { status: "ready", writes, records, completed: completedCohorts(records, writes),
    holders: [...new Map(holders.map(holder => [identityKey(holder.reference.owner), holder])).values()], notices };
}

/** The cohort documents a closeout completes: a conflict arriving by pull leaves a version unchanged, so each is observed. */
function completedCohorts(records: readonly StoreRecord[], writes: readonly Mutation[]): StoreRecord[] {
  return writes.flatMap(write => write.action !== "put" || write.placement?.kind !== "completed" ? []
    : records.filter(record => record.reference.kind === "cohort/document" && sameReference(record.reference, write.reference)).slice(0, 1));
}

/** Resolve one cohort's holdings and retain the evidence used to decide each holding. */
async function observeArchiveHoldings(store: Store, cohort: RecordReference, snapshot: ArchiveCohortSnapshot, completing: ReadonlySet<string>): Promise<
  { status: "ready"; holdings: readonly CohortHolding[]; children: StoreRecord[]; holders: RecordObservation[] } | Extract<ArchiveResult, { status: "rejected" }>> {
  const parents: CohortHoldingCandidate[] = snapshot.open.flatMap(({ record, fields }) => fields.parent === null
    || completing.has(identityKey(record.reference.owner)) ? [] : [{ reference: record.reference, field: "parent", path: fields.parent, completed: false }]);
  const held = await observeCohortHoldings([...snapshot.prospective, ...parents], store, cohort);
  if (held.status !== "known") return { status: "rejected", reason: held.status === "unavailable" ? held.condition : "Cohort holding evidence is unavailable.",
    remedy: { text: "Repair the cohort holding evidence, then retry archive." } };
  const holders = new Set(held.value.map(holding => identityKey(holding.candidate.reference.owner)));
  const subcohorts = snapshot.open.filter(child => holders.has(identityKey(child.record.reference.owner))).map(child => child.record);
  // The complete lifecycle listing excludes any member with open conflicts.
  const members = snapshot.prospective.filter(member => holders.has(identityKey(member.reference.owner)))
    .map(({ reference, version }) => ({ reference, expected: { version, conflicts: [] } }));
  return { status: "ready", holdings: held.value, children: subcohorts, holders: [...members, ...observeRecords(subcohorts)] };
}

function formerHoldingNotices(holdings: readonly CohortHolding[], cohort: StoreRecord): string[] {
  const slug = cohort.reference.owner.name;
  const former = holdings.filter(holding => holding.segments[holding.segment]?.name !== slug
    || holding.segments.some(segment => segment.status === "known" && segment.name !== segment.currentSlug));
  return former.length === 0 ? [] : [`Cohort ${slug} remains open. ${describeCohortHoldings(holdings, slug, cohortDocumentParent(cohort.content))}`];
}

function cohortReferencesFor(cohort: string | null): RecordReference[] {
  const paths = cohort === null ? [] : [cohort, ...(cohort.includes("/") ? [cohort.split("/")[0] ?? ""] : [])];
  return paths.map((path) => recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: path.split("/").at(-1) })));
}

function reportFailure(retry: string, refusal: StoreRefusal): Extract<ArchiveResult, { status: "rejected" }> {
  return persistedFailure(retry, refusal.condition, refusal.remedy, refusal);
}

function completedOutcome(): Extract<TransitionOutcome, { status: "ok" }> {
  const position = { phase: "Shipped", location: "completed" } as const;
  return { status: "ok", verb: "archive", from: position, to: position, legsFired: [], sideEffectsFired: [],
    advisories: [], softFieldsWritten: [], branchFieldWritten: null, suggestion: null };
}
