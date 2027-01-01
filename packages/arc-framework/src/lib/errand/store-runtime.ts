/** expected-version ordinary Errand operations over the selected operational store */
import { isPromotionReentryEvidence } from "./change-request-lifecycle.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import { SlugSchema, ArchiveQuarterSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type RecordReference } from "../store/identity.js";
import type { StoreRefusal } from "../store/refusal.js";
import type { StoreRecord } from "../store/read.js";
import { isCompletedWorkItemTie, observeGeneration, readSlugHistory } from "../store/slug-history.js";
import type { Links, PromotionPull } from "../store/links.js";
import type { BatchInput, Mutation, RecordObservation } from "../store/write.js";
import { createProjectIdentityReader, resolveProjectIdentity } from "../store/project-identity.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../store/operational-sync.js";
import { consumePull, writePullNotices } from "../store/pull-consumption.js";
import { deserializeTransientIdentityRecord, serializeTransientIdentityRecord, type TransientIdentityRecord } from "./identity-record.js";
import { ordinaryErrandTransform, type OrdinaryErrandRecord, type OrdinaryErrandTransition, type OrdinaryErrandTransform } from "./identity-transitions.js";
import { DECISION_ATTEMPTS, decisionWentStale, recordsKeptChanging } from "../inbox/decision.js";
import type { ErrandEntryPlan, StartClaim } from "../inbox/errand-start-entry.js";
import { withProvenance } from "../inbox/refusals.js";
import type { EntryRefusal, EntryVerdict } from "../inbox/left-entry.js";
import { fillingListWarnings } from "../store/filling-lists.js";
import type { IdentityTransactionOutcome } from "./identity-transaction.js";

/** what one transition writes beside the Errand's record and its entries, or null where that is all there is to write */
export type PlanBeside = (primary: StoreRecord) => Promise<ErrandEntryPlan | null>;

/** shared invocation ports; companions join the primary's atomic batch */
export interface ErrandStoreOptions {
  store: Store;
  selectedRecord?: StoreRecord;
  identity: string;
  sync?: StoreSyncPort;
  /** where the pull's notices are written; standard error by default */
  writeNotice?: (line: string) => void;
  projectId?: () => Promise<string>;
  now?: () => string;
  provenanceVerb?: string;
  companionWrites?: readonly Mutation[];
  /** replan entry companions inside this transition without repeating identity or provisioning steps. only a transition that
   * makes an Errand gives its claim too. */
  planCompanions?: (primary: StoreRecord | null, claim?: StartClaim) => Promise<EntryVerdict<ErrandEntryPlan>>;
  /** plan what else a resume writes in its own batch, from what this transaction reads. it is asked again on each attempt,
   * and null adds nothing. a resume takes no other companion, and no other transition asks this. */
  planResume?: PlanBeside;
  /** plan what else the write that retires the Errand holds, from what its transaction reads. it is asked again on each
   * attempt, joins the companions, and null leaves them as they are. undoing a fresh claim asks it too, since that retires
   * the Errand. no other transition does, so a write before the retirement ends nothing. */
  planRetire?: PlanBeside;
  landingCommit?: NonNullable<Links["landingCommit"]>;
  /** whether the read serves `arc errand open`, which may take a slug that only completed work items hold */
  opening?: boolean;
  /** owner UID of the Errand generation the command's plan was made against; a read that finds another live
   * generation under the slug refuses, and so does a transition that finds any other */
  plannedGeneration?: string;
  /** receive the exact owner bound by a successful retirement transaction */
  onRetired?: (owner: StoreRecord["reference"]["owner"]) => void;
}
/** exact readable active record, or an actionable expected failure */
export type StoreErrandRead = { kind: "ready"; record: TransientIdentityRecord | null }
  | { kind: "refused"; reason: string } | { kind: "error"; message: string };
/** `history` fences the completed generations a new Errand reuses the slug of, so a change after the read refuses it */
type Basis = { kind: "ready"; saved: StoreRecord | null; record: OrdinaryErrandRecord | null; history?: readonly RecordObservation[] }
  | Extract<StoreErrandRead, { kind: "refused" | "error" }>;

/** read only active ordinary Errands, pulling through the invocation's sync port first
 * @param options - selected store and identity
 * @param slug - human handle or claim's current slug
 * @param claimId - exact generation for all operations after open
 * @returns valid owned Errand, absence, or refusal
 */
export async function readStoreErrand(options: ErrandStoreOptions, slug: string, claimId?: string): Promise<StoreErrandRead> {
  const basis = await readBasis(options, slug, claimId, false, options.opening === true);
  if (basis.kind !== "ready") return basis;
  // with no live Errand left, the caller decides what a plan for a gone generation means
  return basis.record === null ? { kind: "ready", record: null } : plannedGenerationRefusal(options, slug, basis.saved) ?? { kind: "ready", record: basis.record };
}
/** refuse when the Errand found under the slug is not the generation the command's plan named */
function plannedGenerationRefusal(options: ErrandStoreOptions, slug: string, saved: StoreRecord | null): { kind: "refused"; reason: string } | null {
  if (options.plannedGeneration === undefined) return null;
  const owner = saved?.reference.owner;
  if (owner !== undefined && "uid" in owner && owner.uid === options.plannedGeneration) return null;
  return { kind: "refused", reason: `Errand ${slug} is no longer the generation (UID ${options.plannedGeneration}) this command was `
    + "planned against. No writes were applied; run it again." };
}
/** apply today's pure ordinary transition once against the version observed through the store
 * @param options - invocation and atomic companion writes
 * @param request - exact expected transition and authorization
 * @returns applied/idempotent or the existing expected-state refusal
 */
export async function transitionStoreErrand(options: ErrandStoreOptions, request: OrdinaryErrandTransition): Promise<IdentityTransactionOutcome<OrdinaryErrandRecord | null>> {
  const slug = request.kind === "create" ? request.record.slug : request.previous.slug;
  const claimId = request.kind === "create" ? undefined : request.previous.claimId;
  const basis = await readBasis(options, slug, claimId, request.kind === "retire", request.kind === "create");
  if (basis.kind !== "ready") return transactionFailure(basis);
  if (request.kind === "retire" && basis.saved?.placement?.kind === "completed") return { kind: "idempotent", value: null, tip: null };
  const planned = request.kind === "create" ? null : plannedGenerationRefusal(options, slug, basis.saved);
  if (planned !== null) return planned;
  const owned = request.kind === "create" ? { ...request, record: { ...request.record, owner: SlugSchema.parse(options.identity) } } : request;
  const result = await applyTransform(transitionStorage(options, request), slug, basis, ordinaryErrandTransform(owned),
    request.kind === "retire" ? request.previous : undefined, request.kind === "create" ? request.ownerUid : undefined);
  if (request.kind === "retire" && basis.saved !== null && (result.kind === "applied" || result.kind === "idempotent")) {
    options.onRetired?.(basis.saved.reference.owner);
  }
  return result;
}
/** what one transition writes with: the companions planned for it alone, which are absent where its plan adds nothing */
type TransitionStorage = Omit<ErrandStoreOptions, "planCompanions"> & { promotionPull?: PromotionPull;
  planCompanions?: (primary: StoreRecord | null) => Promise<EntryVerdict<ErrandEntryPlan> | undefined> };
function transitionStorage(options: ErrandStoreOptions, request: OrdinaryErrandTransition): TransitionStorage {
  if (request.kind === "retire") return retirementStorage(options);
  if (request.kind === "create" && options.planCompanions !== undefined) {
    const { planCompanions } = options;
    return { ...options, planCompanions: primary => planCompanions(primary, request.record) };
  }
  if (request.kind !== "resume") return options;
  const { planResume } = options;
  return { ...options, companionWrites: [], planCompanions: planResume === undefined ? undefined : async primary => {
    const plan = primary === null ? null : await planResume(primary);
    return plan === null ? undefined : { status: "ok", result: plan };
  },
    ...(isPromotionReentryEvidence(request.authorization) ? {
      provenanceVerb: "errand-promote-reenter", promotionPull: request.authorization.pull,
    } : {}) };
}
/** add what a retirement alone writes to the companions, which a plan replaces and never joins */
function retirementStorage(options: ErrandStoreOptions): TransitionStorage {
  const { planRetire, planCompanions, companionWrites = [] } = options;
  return planRetire === undefined ? options : { ...options, planCompanions: async primary => {
    const companions = await planCompanions?.(primary);
    if (companions?.status === "refused") return companions;
    const plan = primary === null ? null : await planRetire(primary);
    if (plan === null) return companions;
    return { status: "ok", result: { writes: [...companions?.result.writes ?? companionWrites, ...plan.writes],
      observations: [...companions?.result.observations ?? [], ...plan.observations] } };
  } };
}

/** restore an exact prior generation after provisioning fails, with the same version-bound admission
 * @param options - selected operational store
 * @param previous - generation to locate
 * @param transform - existing rollback computation
 * @param retire - retain this generation at completed when rolling back a fresh claim, with what `planRetire` adds
 * @returns rollback's transaction outcome
 */
export async function transformStoreErrand(options: ErrandStoreOptions, previous: OrdinaryErrandRecord,
  transform: OrdinaryErrandTransform, retire = false): Promise<IdentityTransactionOutcome<OrdinaryErrandRecord | null>> {
  const basis = await readBasis(options, previous.slug, previous.claimId, retire);
  if (retire && basis.kind === "ready" && basis.saved?.placement?.kind === "completed") return { kind: "idempotent", value: null, tip: null };
  return basis.kind === "ready" ? applyTransform(retire ? retirementStorage(options) : options, previous.slug, basis, transform, retire ? previous : undefined) : transactionFailure(basis);
}
async function readBasis(options: ErrandStoreOptions, slug: string, claimId?: string, completed = false, opening = false): Promise<Basis> {
  const pulled = consumePull(await (options.sync ?? bindStoreSyncPort(options.store)).pull());
  writePullNotices(pulled.notices, options.writeNotice);
  if (pulled.kind === "stop") return { kind: "refused", reason: pulled.reason };
  const found = options.selectedRecord === undefined
    ? await options.store.lookup(claimId === undefined ? { kind: "slug", slug: SlugSchema.parse(slug) }
      : { kind: "claim", claim: { kind: "errand", slug: SlugSchema.parse(slug), claimId } })
    : { status: "ok" as const, result: { reference: options.selectedRecord.reference } };
  if (found.status === "refused") {
    if (found.refusal.code === "not-found") return { kind: "ready", saved: null, record: null };
    return opening && claimId === undefined && isCompletedWorkItemTie(found.refusal) ? openOverHistory(options, slug, found.refusal.candidates)
      : { kind: "refused", reason: formatRefusal(found.refusal) };
  }
  const read = await options.store.read({ reference: found.result.reference });
  if (read.status === "refused" && read.refusal.code === "not-found" && options.selectedRecord !== undefined) return { kind: "ready", saved: null, record: null };
  if (read.status === "refused") return { kind: "refused", reason: formatRefusal(read.refusal) };
  const { reference, placement } = read.result;
  if (opening && claimId === undefined && placement?.kind === "completed"
    && (reference.kind === "work-item/meta" || reference.kind === "work-item/record")) return openOverHistory(options, slug, [reference]);
  return decodeBasis(read.result, slug, options.identity, completed);
}
/** completed work items under the slug are history an opening Errand may take, unless one still has conflicts */
async function openOverHistory(options: ErrandStoreOptions, slug: string, named: readonly RecordReference[]): Promise<Basis> {
  const history = await readSlugHistory(options.store, slug, named);
  if (history.status === "refused") return { kind: "refused", reason: formatRefusal(history.refusal) };
  for (const record of history.result) {
    const conflict = errandConflict(record);
    if (conflict !== null) return conflict;
  }
  return { kind: "ready", saved: null, record: null, history: history.result.map(observeGeneration) };
}
function decodeBasis(saved: StoreRecord, slug: string, identity: string, completed: boolean): Basis {
  const conflict = errandConflict(saved);
  if (conflict !== null) return conflict;
  if (saved.reference.kind !== "work-item/record") return { kind: "refused",
    reason: `The slug ${slug} belongs to ${saved.reference.kind === "cohort/document" ? "a cohort" : "a design unit"};`
      + ` choose another Errand slug.` };
  if (saved.placement?.kind !== "active" && !(completed && saved.placement?.kind === "completed")) return { kind: "ready", saved: null, record: null };
  const decoded = deserializeTransientIdentityRecord(saved.content, saved.reference.owner.name);
  if (decoded.kind !== "valid" || decoded.record.kind !== "errand" || decoded.record.purpose !== "errand") {
    return { kind: "refused", reason: `Malformed Errand record ${saved.reference.owner.name}: ${decoded.kind === "malformed" ? decoded.message : decoded.kind}. Repair the record, then retry.` };
  }
  const record = decoded.record;
  if (record.owner === undefined) return { kind: "refused", reason: `Malformed Errand record ${slug}: owner is missing. Repair its owner, then retry.` };
  if (record.owner !== identity) return { kind: "refused", reason: `Errand ${slug} is owned by ${record.owner}. Choose another slug for a new Errand.` };
  return { kind: "ready", saved, record };
}
async function applyTransform(options: TransitionStorage, slug: string, basis: Extract<Basis, { kind: "ready" }>,
  transform: OrdinaryErrandTransform, retirement?: OrdinaryErrandRecord, ownerUid?: string): Promise<IdentityTransactionOutcome<OrdinaryErrandRecord | null>> {
  const records = new Map<string, TransientIdentityRecord>(basis.record === null ? [] : [[slug, basis.record]]);
  const decision = transform(records);
  if (decision.kind !== "applied") return decision.kind === "idempotent" ? { ...decision, tip: null } : decision;
  const computed = decision.records.get(slug);
  if (computed === undefined && retirement === undefined) return { kind: "refused", reason: "Errand removal requires an exact retirement generation." };
  const prepared = await prepareMutation(options, slug, basis.saved, computed, retirement, ownerUid);
  if (prepared.kind === "refused") return prepared;
  return writeTransform(options, slug, basis, prepared, decision.value, retirement !== undefined);
}

type PreparedMutation = Extract<Awaited<ReturnType<typeof prepareMutation>>, { kind: "ready" }>;

type TransformOutcome = IdentityTransactionOutcome<OrdinaryErrandRecord | null>;

async function writeTransform(options: TransitionStorage, slug: string,
  basis: Extract<Basis, { kind: "ready" }>, prepared: PreparedMutation, value: OrdinaryErrandRecord | null, retiring: boolean): Promise<TransformOutcome> {
  for (let attempt = 1; ; attempt += 1) {
    const written = await writeTransformAttempt(options, basis, prepared, value, retiring);
    if (written.kind !== "stale") return written;
    const reread = await rereadExpectedMutation(options.store, slug, prepared, value);
    if (reread !== null) return reread;
    if (!written.retryable) return changedIdentity(slug);
    if (attempt === DECISION_ATTEMPTS) return refuseEntryDecision(recordsKeptChanging(written.refusal).refusal);
  }
}

async function writeTransformAttempt(options: TransitionStorage, basis: Extract<Basis, { kind: "ready" }>,
  { reference, mutation }: PreparedMutation, value: OrdinaryErrandRecord | null, retiring: boolean): Promise<TransformOutcome
    | { kind: "stale"; refusal: Extract<StoreRefusal, { code: "version-conflict" }>; retryable: boolean }> {
  const history = basis.history ?? [];
  const plan = await options.planCompanions?.(basis.saved);
  if (plan?.status === "refused") return refuseEntryDecision(plan.refusal);
  const companions = plan?.result.writes ?? options.companionWrites ?? [];
  const primaryGuard = companions.find(write => sameReference(write.reference, reference));
  if (primaryGuard !== undefined && primaryGuard.expected !== mutation.expected) return { kind: "refused", reason: "The Errand primary changed after entry preparation. Read its entries again, then retry; no writes were applied." };
  const observations = [...history, ...plan?.result.observations ?? []];
  const batch: BatchInput = { writes: [mutation, ...companions.filter(write => !sameReference(write.reference, reference))],
    provenance: { verb: options.provenanceVerb ?? "errand", lifecycleAction: retiring ? "retire" : "update",
      ...(options.promotionPull === undefined ? {} : { promotionPull: options.promotionPull }) },
    ...(observations.length === 0 ? {} : { observations }) };
  const written = await options.store.batch(batch);
  if (written.status === "ok") {
    if (plan !== undefined) writePullNotices(fillingListWarnings(written.result).map(({ reason }) => reason), options.writeNotice);
    return { kind: "applied", value, tip: "store" };
  }
  if (written.refusal.code !== "version-conflict") return plan === undefined
    ? { kind: "refused", reason: formatRefusal(written.refusal) } : refuseEntryDecision(withProvenance(written.refusal));
  const identityRecords = [reference, ...history.map(observed => observed.reference)];
  const changed = written.refusal.records.some(record => identityRecords.some(identity => sameReference(identity, record)));
  return { kind: "stale", refusal: written.refusal, retryable: plan !== undefined && !changed && decisionWentStale(written.refusal, batch) };
}

function refuseEntryDecision(entryRefusal: EntryRefusal): Extract<TransformOutcome, { kind: "refused" }> {
  return { kind: "refused", reason: formatRefusal(entryRefusal), entryRefusal };
}

function changedIdentity(slug: string): Extract<TransformOutcome, { kind: "refused" }> {
  return { kind: "refused", reason: `Identity '${slug}' changed before the requested transition`, recordChanged: true };
}

async function rereadExpectedMutation(store: Store, slug: string, { reference, mutation, content, placement, links }: PreparedMutation,
  value: OrdinaryErrandRecord | null): Promise<IdentityTransactionOutcome<OrdinaryErrandRecord | null> | null> {
  const reread = await store.read({ reference });
  if (reread.status === "ok") {
    const conflict = errandConflict(reread.result);
    if (conflict !== null) return conflict;
    if (agrees(reread.result, content, placement.kind, links)) return { kind: "idempotent", value, tip: null };
    if (mutation.expected !== null && placement.kind === "active" && reread.result.placement?.kind === "completed") return { kind: "refused",
      reason: `Errand '${slug}' ended before the requested transition. Choose an open Errand and retry.`, recordChanged: true };
    if (reread.result.version === mutation.expected) return null;
  } else if (reread.refusal.code === "not-found" && mutation.expected === null) return null;
  return changedIdentity(slug);
}
function errandConflict(saved: StoreRecord): Extract<Basis, { kind: "refused" }> | null {
  return saved.conflicts.length === 0 ? null : { kind: "refused", reason:
    `The Errand primary has unresolved conflicts: ${saved.conflicts.map(reference => JSON.stringify(reference)).join(", ")}. Resolve the named conflict records, then retry the Errand command.` };
}
function transactionFailure(failure: Extract<Basis, { kind: "refused" | "error" }>): IdentityTransactionOutcome<never> {
  return failure.kind === "error" ? { ...failure, stage: "basis" } : failure;
}
function formatRefusal(refusal: { code: string; condition: string; remedy: { text: string } }): string {
  return `${refusal.code}: ${refusal.condition} ${refusal.remedy.text}`;
}

/** read the owner generation already named by a planned Errand description write */
export function plannedErrandOwnerUid(slug: string, writes: readonly Mutation[] | undefined): string | undefined {
  const owner = writes?.find(write => write.action === "put" && write.reference.kind === "work-item/description"
    && write.reference.owner.type === "work-item" && write.reference.owner.name === slug)?.reference.owner;
  return owner?.type === "work-item" ? owner.uid : undefined;
}

async function prepareMutation(options: TransitionStorage, slug: string, saved: StoreRecord | null,
  computed: TransientIdentityRecord | undefined, retirement: OrdinaryErrandRecord | undefined, ownerUid: string | undefined) {
  const now = options.now?.() ?? new Date().toISOString();
  if (computed === undefined && retirement === undefined) return { kind: "refused" as const, reason: "Errand removal requires an exact retirement generation." };
  const value = computed ?? { ...retirement, updatedAt: now } as OrdinaryErrandRecord;
  const content = serializeTransientIdentityRecord(value);
  const reference = saved?.reference ?? recordReferences["work-item/record"](OwnerIdentitySchema.parse({
    type: "work-item", name: slug, uid: ownerUid ?? plannedErrandOwnerUid(slug, options.companionWrites),
  }));
  let links = saved?.links;
  if (saved === null) {
    const project = await resolveProjectIdentity(options.projectId ?? createProjectIdentityReader(options.store));
    if (project.status !== "ready") return { kind: "refused" as const, reason: `${project.reason} ${project.remedy.text}` };
    if (value.branch === null) return { kind: "refused" as const, reason: "An ordinary Errand must name its code branch." };
    links = { branches: [{ repository: project.id, ref: value.branch, linkedAs: "created", excluded: [] }] };
  }
  if (retirement !== undefined) links = retirementLinks(links, options.landingCommit);
  const date = new Date(now), quarter = ArchiveQuarterSchema.parse(`${date.getUTCFullYear()}-q${Math.floor(date.getUTCMonth() / 3) + 1}`);
  const placement = retirement === undefined ? { kind: "active" as const } : { kind: "completed" as const, quarter };
  const mutation: Mutation = { action: "put", reference, expected: saved?.version ?? null, content, placement,
    ...(links === undefined ? {} : { links }) };
  return { kind: "ready" as const, mutation, content, links, placement, reference };
}
function retirementLinks(links: Links | undefined, landingCommit: Links["landingCommit"]): Links {
  const remaining = { ...links };
  delete remaining.landingCommit;
  return { ...remaining, ...(landingCommit === undefined ? {} : { landingCommit }) };
}
function agrees(saved: StoreRecord, content: string, placement: string, links: Links | undefined): boolean {
  // the ref store canonicalizes the JSON of a landed identity
  const decoded = deserializeTransientIdentityRecord(saved.content, saved.reference.owner.name);
  return decoded.kind === "valid" && canonicalize(decoded.record) === canonicalize(JSON.parse(content))
    && saved.placement?.kind === placement && canonicalize(saved.links ?? {}) === canonicalize(links ?? {});
}
