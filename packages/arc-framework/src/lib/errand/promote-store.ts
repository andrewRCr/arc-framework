/** store-backed frame steps composed by ordinary Errand promotion */
import { readHistoricalMetaNextAction } from "../store/kinds/meta/history.js";
import { withRepositoryReviewOperationLock } from "../../scripts/review-gate/hosts/local/git-common-state.js";
import { laneContinuationOperationId } from "../../scripts/review-gate/lane-progress.js";
import { promotionFixNextAction, readPromotionFixSelection, readPromotionOutstandingFixes, resolvePromotionFixSelection,
  type PromotionFixFlags } from "./promote-review-fixes.js";
import type { PromotionFixSelection } from "./promotion-result.js";
import type { ReviewCheckoutReads } from "../../scripts/review-gate/runtime/command-reads.js";
import { SlugSchema, type CanonicalDigest } from "../kernel/index.js";
import { TransientIdentityRecordV3Schema, type TransientIdentityRecordV3 } from "./identity-record.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { PromoteFloor, PromoteOrdinaryErrandDependencies, PromotionFrameReceipt, PromotionFrameResult } from "./promote.js";
import { renderMetaFile } from "../store/kinds/meta/writers.js";
import { ParsedMetaRecordSchema, MetaPrioritySchema, MetaWorkClassSchema } from "../active/meta-schema.js";
import { RecordReferenceSchema, sameReference } from "../store/identity.js";
import { batchLifecycleWrites, mergeLifecycleLinks, recordWritePlacement, workUnitMetaPath } from "../store/lifecycle-write.js";
import { workBranchName } from "../store/lifecycle-branch.js";
import { GitProcessError } from "../git/process-error.js";
import type { GitExec } from "../git/exec.js";
import type { Store, HistoryEntry } from "../store/contract.js";
import { CommitShaSchema, type PromotionPull } from "../store/links.js";
import type { StoreRecord } from "../store/read.js";
import { ownerHolderRequest } from "../work-unit/locus-ports.js";
import { checkCreationAdmission, renderCreationAdmissionRefusal } from "../store/creation-admission.js";
import { bindPromotionReentry, type PromotionReentryEvidence } from "./change-request-lifecycle.js";
import { checkPromotionPull, promotionRetry } from "./promote-change-request.js";
import { settleCreationSlugEdges } from "../store/creation-slug-settlement.js";
import { planRunEnd } from "../autonomy/run-end.js";
import { describeOwed, type OwedPromotion } from "./promote-owed.js";
/** caller-owned checkout frame metadata stays outside these storage steps */
export interface StorePromotionOptions extends PromotionFixFlags {
  reads?: ReviewCheckoutReads;
  store: Store; exec: GitExec; repository: string; slug: string; name: string; type?: string;
  floor: PromoteFloor; owner: string; identity: string; priority?: string; class?: string;
  base?: string; confirmForeignGeneration?: string; json?: boolean;
  reentry?: {
    cwd: string;
    run(record: OrdinaryErrandRecord, evidence: PromotionReentryEvidence, uid: string): Promise<StorePromotionCheckoutResult>;
  };
  checkout: (record: OrdinaryErrandRecord, mode: "replaceFrame" | "recoverPromoted", uid: string) => Promise<StorePromotionCheckoutResult>;
}
/** exact checkout selected by caller-owned terminal or recovery authority */
export type StorePromotionCheckoutResult = ({ kind: "ready"; /** where the Errand was resumed for this, what that said of its grant, or null */ resumedNote?: string | null }
  & Pick<PromotionFrameReceipt, "checkoutPath" | "allocation" | "parentCheckoutPath">)
  | Exclude<PromotionFrameResult, PromotionFrameReceipt>;
type BoundStorePromotionOptions = StorePromotionOptions & { cwd: string; frame: Pick<PromotionFrameReceipt, "checkoutPath" | "allocation" | "parentCheckoutPath"> };
/** storage-facing dependency slots; settlement remains the runtime caller's responsibility */
export type StorePromotionSteps = Pick<PromoteOrdinaryErrandDependencies, "readIdentity" | "recoverPromoted" | "replaceFrame" | "retire">;

/** build expected-version role change and its recoverable branch cut
 * @param options - bound store, Git, target, floor, and checkout metadata
 * @returns identity, frame, recovery, and retirement steps for the existing composition
 */
export function createStorePromotionSteps(options: StorePromotionOptions): StorePromotionSteps {
  let basis: StoreRecord | undefined;
  return {
    readIdentity: async () => {
      const primary = await readPrimary(options);
      if (primary.kind !== "ready") return primary;
      basis = primary.record ?? undefined;
      if (basis === undefined || basis.reference.kind === "work-item/meta" || basis.placement?.kind !== "active") return { kind: "ready", record: null };
      try {
        const record = TransientIdentityRecordV3Schema.parse(JSON.parse(basis.content));
        const reason = sourceOwnerRefusal(options.identity, record);
        return reason === null ? { kind: "ready", record } : { kind: "refused", reason };
      }
      catch (error) { return { kind: "error", message: message(error) }; }
    },
    recoverPromoted: async () => recover(options),
    replaceFrame: async (source) => {
      if (basis === undefined || basis.reference.kind !== "work-item/record") return refused("No exact Errand primary was read before promotion.");
      return replace(options, source, basis);
    },
    retire: () => Promise.resolve({ kind: "idempotent" }),
  };
}
async function readPrimary(options: StorePromotionOptions): Promise<{ kind: "ready"; record: StoreRecord | null } | { kind: "refused"; reason: string }> {
  const lookup = await options.store.lookup({ kind: "slug", slug: SlugSchema.parse(options.slug) });
  if (lookup.status === "refused") return lookup.refusal.code === "not-found" ? { kind: "ready", record: null }
    : { kind: "refused", reason: `${lookup.refusal.condition} ${lookup.refusal.remedy.text}` };
  const read = await options.store.read({ reference: lookup.result.reference });
  if (read.status === "refused") return { kind: "refused", reason: `${read.refusal.condition} ${read.refusal.remedy.text}` };
  const conflict = primaryConflict(read.result);
  return conflict === undefined ? { kind: "ready", record: read.result } : { kind: "refused", reason: conflict };
}
async function replace(input: StorePromotionOptions, source: OrdinaryErrandRecord, basis: StoreRecord): Promise<PromotionFrameResult> {
  const admission = await checkCreationAdmission(input.store, input.name, [basis.reference.owner]);
  if (admission.kind !== "free") {
    const rendered = renderCreationAdmissionRefusal(input.name, admission);
    return refused(`${rendered.condition} ${rendered.remedy.text}`);
  }
  const prepared = await prepareReplacement(input, source, basis);
  if (prepared.kind !== "ready") return prepared;
  return replaceUnderReviewLock(prepared, source);
}

type PreparedReplacement = Extract<Awaited<ReturnType<typeof prepareReplacement>>, { kind: "ready" }>;

async function replaceUnderReviewLock(prepared: PreparedReplacement, source: OrdinaryErrandRecord): Promise<PromotionFrameResult> {
  const { options, basis, tip } = prepared;
  const { reads, cwd, repository } = options;
  if (reads === undefined) return finishReplacement(prepared, source);
  const uid = ownerHolderRequest(basis).uid;
  const lock = laneContinuationOperationId({ lane: "standard", repositoryId: repository, headSha: tip,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: source.claimId, headSha: tip } });
  return withRepositoryReviewOperationLock(reads.exec, cwd, lock, 10_000,
    () => withRepositoryReviewOperationLock(reads.exec, cwd, `review-admission/${uid}`, 10_000,
      () => finishReplacement({ ...prepared, options: { ...options, store: reads.live } }, source), reads), reads);
}

async function finishReplacement(prepared: PreparedReplacement, source: OrdinaryErrandRecord): Promise<PromotionFrameResult> {
  const { options, tip, closedChangeRequest, basis } = prepared;
  const fixes = await prepareFixSelection(options, basis, source);
  if (fixes.kind === "refused") return fixes;
  if (source.state !== "awaiting-merge") return writeReplacement(prepared, source, fixes.fixes);
  // what is owed is looked at after this, since no other command resumes an Errand whose request is closed, and only a checkout that holds it takes an answer
  const reentered = await reenterSource(options, source, basis, tip, closedChangeRequest);
  if (reentered.kind !== "ready") return reentered;
  return writeReplacement({ ...prepared, ...reentered }, source, fixes.fixes);
}

async function writeReplacement(prepared: PreparedReplacement & { resumed?: OwedPromotion["resumed"] }, source: OrdinaryErrandRecord,
  fixes: PromotionFixSelection): Promise<PromotionFrameResult> {
  const { options, tip, closedChangeRequest, branch, inherited, basis: readyBasis } = prepared;
  const run = await planRunEnd({ store: options.store, owner: readyBasis.reference.owner, end: { type: "close", end: "promoted" }, checkoutRoot: options.cwd,
    identity: options.identity, verb: "arc errand promote", now: () => new Date(), random: Math.random });
  const owed = describeOwed(run.owed, { slug: source.slug, retry: retry(options), resumed: prepared.resumed ?? null });
  if (owed !== null) return refused(owed);
  const reference = RecordReferenceSchema.parse({ ...readyBasis.reference, kind: "work-item/meta", owner: { ...readyBasis.reference.owner, name: options.name } });
  const content = promotionMeta(options, source, branch, fixes);
  const placement = recordWritePlacement(readyBasis);
  const links = mergeLifecycleLinks(readyBasis.links, { branches: [{ repository: options.repository, ref: branch, linkedAs: "created", excluded: inherited.excluded }] });
  const settlement = await settleCreationSlugEdges(options.store, options.name, reference.owner);
  const metaPath = await workUnitMetaPath(options.cwd, { ...readyBasis, reference });
  const written = await batchLifecycleWrites(options.store, [{ action: "put", reference, expected: readyBasis.version, content,
    ...(placement === undefined ? {} : { placement }), links }, ...settlement.writes, ...run.plan?.writes ?? []],
  { verb: "errand-promote", lifecycleAction: "promote", codeHead: tip,
    ...(closedChangeRequest === null ? {} : { promotionPull: closedChangeRequest }) }, [...settlement.observations, ...run.plan?.observations ?? []]);
  if (written.status === "refused") return refused(`${written.refusal.code}: ${written.refusal.condition}\n${written.refusal.remedy.text}`);
  await options.exec("git", ["branch", branch, tip], { cwd: options.cwd });
  await options.exec("git", ["switch", branch], { cwd: options.cwd });
  const meta = await options.store.read({ reference });
  if (meta.status === "refused") return refused(meta.refusal.condition);
  const conflict = primaryConflict(meta.result);
  if (conflict !== undefined) return refused(conflict);
  return { ...receipt(options, meta.result, source, branch, "applied", metaPath, fixes, closedChangeRequest), run: run.news };
}
async function prepareReplacement(input: StorePromotionOptions, source: OrdinaryErrandRecord, basis: StoreRecord) {
  const uid = ownerHolderRequest(basis).uid;
  const checkout = source.state === "awaiting-merge" && input.reentry !== undefined
    ? { kind: "ready" as const, checkoutPath: input.reentry.cwd, allocation: "primary" as const, parentCheckoutPath: null }
    : await input.checkout(source, "replaceFrame", uid);
  if (checkout.kind !== "ready") return checkout;
  const options: BoundStorePromotionOptions = { ...input, cwd: checkout.checkoutPath, frame: checkout };
  const branch = `${options.type ?? "feat"}/${options.name}`;
  const inherited = basis.links?.branches?.find((link) => link.repository === options.repository && workBranchName(link.ref) === source.branch);
  if (inherited === undefined) return refused("The Errand's exact repository-qualified branch link is missing.");
  await options.exec("git", ["check-ref-format", "--branch", branch], { cwd: options.cwd });
  if (await localBranchExists(options, branch)) {
    return refused(`The target branch ${branch} already exists; choose another design-unit name or type.`);
  }
  const tip = await sourceBranchTip(options, source.branch);
  const pull = await checkReplacementPull(options, source, basis, tip);
  if (pull?.kind === "refused") return pull;
  if (tip === undefined) return refused(
    `Local Errand branch '${source.branch}' is missing. Fetch its work, restore the local branch, then retry: ${retry(input)}`);
  const closedChangeRequest = pull?.closedChangeRequest ?? null;
  return { kind: "ready" as const, options, basis, tip, closedChangeRequest, branch, inherited };
}

async function prepareFixSelection(options: BoundStorePromotionOptions, basis: StoreRecord,
  source: OrdinaryErrandRecord) {
  const { store, repository: repositoryId } = options;
  const outstanding = await readPromotionOutstandingFixes({ store, repositoryId, owner: basis.reference.owner }, source);
  const selected = resolvePromotionFixSelection(outstanding, options, retry(options));
  return selected.kind === "ready" ? selected : { ...refused(selected.message),
    reason: "promotion-fix-selection-required" as const, outstandingFixes: outstanding };
}

async function checkReplacementPull(options: BoundStorePromotionOptions, source: OrdinaryErrandRecord, basis: StoreRecord, tip: string | undefined) {
  if (options.base === undefined) return null;
  let recorded: PromotionPull | undefined;
  if (source.state === "open") {
    const history = await options.store.history({ reference: basis.reference });
    if (history.status === "refused") return refused(`${history.refusal.condition} ${history.refusal.remedy.text}`);
    const prior = history.result.find(entry => entry.version === basis.version)?.provenance;
    if (prior !== undefined && "verb" in prior && prior.verb === "errand-promote-reenter") recorded = prior.promotionPull;
  }
  return checkPromotionPull({ exec: options.exec, cwd: options.cwd, source, cut: tip, base: options.base,
    retry: retry(options), recorded });
}

async function reenterSource(options: BoundStorePromotionOptions, source: Extract<OrdinaryErrandRecord, { state: "awaiting-merge" }>,
  basis: StoreRecord, tip: string, pull: PromotionPull | null) {
  const evidence = pull === null ? null : bindPromotionReentry(source.changeRequest, pull, tip);
  if (options.reentry === undefined || evidence === null) return { kind: "refused" as const,
    reason: "change-request-unverifiable" as const, message: `The Errand's retained pull request is unconfirmed. ` +
      `Verify its recorded branch, base, and head on GitHub, then retry: ${retry(options)}` };
  const uid = ownerHolderRequest(basis).uid;
  const checkout = await options.reentry.run(source, evidence, uid);
  if (checkout.kind !== "ready") return checkout;
  const reopened = await readPrimary(options);
  if (reopened.kind !== "ready") return refused(reopened.reason);
  const record = reopened.record;
  if (record === null || !sameReference(record.reference, basis.reference) || !isReenteredSource(record, source)) {
    return refused(`The Errand generation changed after re-entry. Inspect the current Errand, then retry: ${retry(options)}`);
  }
  const bound = { ...options, cwd: checkout.checkoutPath, frame: checkout };
  if (await sourceBranchTip(bound, source.branch) !== tip) {
    return refused(`The Errand branch moved after re-entry. Inspect its new head, then retry: ${retry(options)}`);
  }
  return { kind: "ready" as const, options: bound, basis: record, resumed: { checkoutPath: checkout.checkoutPath, note: checkout.resumedNote ?? null } };
}

function isReenteredSource(record: StoreRecord, previous: OrdinaryErrandRecord): boolean {
  const current = TransientIdentityRecordV3Schema.parse(JSON.parse(record.content));
  return current.kind === "errand" && current.purpose === "errand" && current.state === "open"
    && current.slug === previous.slug && current.claimId === previous.claimId && current.branch === previous.branch
    && current.owner === previous.owner;
}

function retry(options: StorePromotionOptions): string {
  return promotionRetry({ ...options, type: options.type ?? "feat" });
}

function primaryConflict(record: StoreRecord): string | undefined {
  return record.conflicts.length === 0 ? undefined
    : `The promotion primary has unresolved conflicts: ${record.conflicts.map((reference) => JSON.stringify(reference)).join(", ")}. Resolve the named conflict records, then retry this promotion.`;
}
function promotionMeta(options: StorePromotionOptions, source: OrdinaryErrandRecord, branch: string, fixes: PromotionFixSelection): string {
  return renderMetaFile(options.name, { owner: options.owner, branch, state: options.floor === "derivation" ? "Planning" : "Active",
    currentWorkflow: options.floor === "derivation" ? "draft-design" : "process-task-loop",
    nextAction: promotionFixNextAction(options.floor === "derivation" ? "Resolve the design before further implementation."
      : "Backfill a brief spec and task list, then continue implementation.", fixes),
    promotionReceipt: `errand-v1/${source.slug}/${source.claimId}`,
    ...(options.priority === undefined ? {} : { priority: MetaPrioritySchema.parse(options.priority) }),
    ...(options.class === undefined ? {} : { workClass: MetaWorkClassSchema.parse(options.class) }) });
}
async function recover(options: StorePromotionOptions): Promise<PromotionFrameResult | null> {
  const read = await readPrimary(options);
  if (read.kind !== "ready") return refused(read.reason);
  if (read.record === null || read.record.reference.kind !== "work-item/meta") return null;
  const meta = read.record, fields = ParsedMetaRecordSchema.parse(meta.fields);
  const history = await options.store.history({ reference: meta.reference });
  if (history.status === "refused") return refused(history.refusal.condition);
  const recovered = sourceFromHistory(history.result, fields.promotionReceipt, meta);
  if (recovered === undefined || meta.reference.owner.name !== options.name) return refused("The primary lacks this exact Errand promotion receipt and history.");
  const { source, tip, recorded, fixes } = recovered;
  const ownerFailure = sourceOwnerRefusal(options.identity, source);
  if (ownerFailure !== null) return { kind: "refused", reason: "identity-conflict", message: ownerFailure };
  const checkout = await options.checkout(source, "recoverPromoted", ownerHolderRequest(meta).uid);
  if (checkout.kind !== "ready") return checkout;
  const bound: BoundStorePromotionOptions = { ...options, cwd: checkout.checkoutPath, frame: checkout };
  if (tip === undefined) return refused("The promotion role-write history lacks its exact cut commit. Inspect and repair that evidence before retrying this promotion.");
  const branch = `${options.type ?? "feat"}/${options.name}`;
  const linked = meta.links?.branches?.some((link) => link.repository === options.repository && link.ref === branch && link.linkedAs === "created");
  if (!linked) return refused("The promoted work branch's created link is missing.");
  const pull = options.base === undefined ? null : await checkPromotionPull({ exec: options.exec, cwd: bound.cwd,
    source, cut: tip, base: options.base, retry: retry(options), recorded, afterRoleWrite: true });
  if (pull?.kind === "refused") return pull;
  const metaPath = await workUnitMetaPath(bound.cwd, meta);
  const current = await localBranchTip(bound, branch);
  if (current !== undefined && current !== tip) return refused(
    `Promotion branch conflict: ${branch} is at ${current}, but the role write recorded ${tip}. Preserve the existing branch, repair the target to that recorded cut (or move the unrelated branch aside), then retry this exact promotion.`);
  if (current === undefined) await options.exec("git", ["branch", branch, tip], { cwd: bound.cwd });
  await options.exec("git", ["switch", branch], { cwd: bound.cwd });
  return receipt(bound, meta, source, branch, "idempotent", metaPath, fixes, pull?.closedChangeRequest);
}
function sourceOwnerRefusal(identity: string, source: TransientIdentityRecordV3): string | null {
  if (source.kind !== "errand" || source.purpose !== "errand") return null;
  if (source.owner === undefined) return `Errand ${source.slug}: owner is missing. Repair its owner, then retry promotion.`;
  return source.owner === identity ? null : `Errand ${source.slug} is owned by ${source.owner}. Run this promotion as its owner ${source.owner}.`;
}
function sourceFromHistory(entries: readonly HistoryEntry[],
  promotionReceipt: string | null, meta: StoreRecord): { source: OrdinaryErrandRecord; tip: string | undefined; recorded?: PromotionPull; fixes: PromotionFixSelection } | undefined {
  for (const [index, entry] of entries.entries()) {
    if (entry.reference.kind !== "work-item/record" || entry.content === null) continue;
    let decoded: unknown; try { decoded = JSON.parse(entry.content); } catch { continue; }
    const parsed = TransientIdentityRecordV3Schema.safeParse(decoded);
    if (!parsed.success || parsed.data.kind !== "errand" || parsed.data.purpose !== "errand") continue;
    const source = parsed.data;
    if (promotionReceipt !== `errand-v1/${source.slug}/${source.claimId}`) continue;
    const role = entries[index - 1];
    const provenance = role?.provenance;
    const promotion = role?.reference.kind === "work-item/meta" && sameReference(role.reference, meta.reference)
      && provenance !== undefined && "verb" in provenance && provenance.verb === "errand-promote"
      && provenance.lifecycleAction === "promote" ? provenance : undefined;
    return { source, tip: promotion?.codeHead, recorded: promotion?.promotionPull,
      fixes: readPromotionFixSelection(promotion === undefined || role === undefined ? null : readHistoricalMetaNextAction(role)) };
  }
  return undefined;
}
function receipt(options: BoundStorePromotionOptions, meta: StoreRecord, source: OrdinaryErrandRecord, branch: string,
  kind: "applied" | "idempotent", metaPath: string, fixes: PromotionFixSelection, closed?: PromotionFrameReceipt["closedChangeRequest"]): PromotionFrameReceipt {
  return { ...options.frame, kind, subject: { slug: source.slug, claimId: source.claimId },
    generation: `errand-v1/${source.slug}/${source.claimId}`, branch, metaPath,
    fixes, closedChangeRequest: closed == null ? null : { number: closed.number, url: closed.url },
    metaCommitted: true, uid: ownerHolderRequest(meta).uid, originEntry: source.originEntry,
    originEntrySourceDigest: source.origin === "inbox" ? source.originEntrySourceDigest as CanonicalDigest | null : null };
}
async function sourceBranchTip(options: BoundStorePromotionOptions, branch: string): Promise<string | undefined> {
  try {
    return CommitShaSchema.parse((await options.exec("git",
      ["--no-replace-objects", "rev-parse", "--verify", `refs/heads/${branch}^{commit}`],
      { cwd: options.cwd, objectAccess: "local-only" })).stdout.trim());
  } catch (error) {
    if (error instanceof GitProcessError && error.exitCode === 128) return undefined;
    throw error;
  }
}
async function localBranchExists(options: BoundStorePromotionOptions, branch: string): Promise<boolean> {
  return (await localBranchTip(options, branch)) !== undefined;
}
async function localBranchTip(options: BoundStorePromotionOptions, branch: string): Promise<string | undefined> {
  try { return CommitShaSchema.parse((await options.exec("git", ["--no-replace-objects", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`],
    { cwd: options.cwd, objectAccess: "local-only" })).stdout.trim()); }
  catch (error) { if (error instanceof GitProcessError && error.exitCode === 1) return undefined; throw error; }
}
function refused(message: string): Extract<PromotionFrameResult, { kind: "refused" }> { return { kind: "refused", reason: "promotion-source-invalid", message }; }
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
