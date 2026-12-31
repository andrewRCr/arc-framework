/** Atomic local mutations and backend-enriched provenance for reference contract tests. */
import { isTerminalSnapshotRepair } from "../../../src/lib/store/kinds/lineage/repair.js";


import { assignCompletedCohorts } from "./cohort-placement.js";
import { randomUUID } from "node:crypto";
import {
  WriteInputSchema, BatchInputSchema, ConflictRecordSchema, LinksSchema, ReadPlacementSchema, RecordReferenceSchema, familyOf, sameOwner, type BatchInput, type BatchResult, type ConflictRecord, type Mutation, type ReadPlacement,
  type StoreRefusal, type StoreResult, type WriteInput, type WriteResult, type OwnerIdentity, sameReference,
} from "../../../src/lib/store/index.js";
import { ArchiveSequenceSchema } from "../../../src/lib/kernel/index.js";
import type { ReferenceContext } from "./context.js";
import {
  advanceMemoryState, canonicalReference, generationAliases, ownerNameKey, recordKey, type MemoryRecord,
} from "./model.js";
import { malformed, ok, namespaceAdmission, recordAdmission, refused, surfaceLock, versionConflict } from "./refusals.js";
import { splitEntryList } from "../../../src/lib/store/concurrency/index.js";
import { entryConfig, mergeBase, mergeContents, persistedContent, storeConflicts } from "./merge.js";
import { withStateQueue } from "./state-queue.js";
import { checkPreparedWrites, createReferenceWriteBefore } from "./write-checks.js";
import { indexIdentities } from "./identities.js";
import { checkProjectionAdmission, projectionObservationRefusal } from "../../../src/lib/store/projection/admission-check.js";
import { checkRecordObservations } from "../../../src/lib/store/record-observations.js";
import { readReference } from "./read.js";
import { proposedBirths, retainCreationReceipt } from "./creation-receipts.js";
import { malformedStoreInput } from "../../../src/lib/store/malformed-input.js";

function detachedWrite(write: WriteInput): WriteInput {
  return { ...write, reference: structuredClone(write.reference), provenance: structuredClone(write.provenance),
    ...(write.resolves === undefined ? {} : { resolves: structuredClone(write.resolves) }),
    ...(write.action === "put" ? {
      ...(write.placement === undefined ? {} : { placement: structuredClone(write.placement) }),
      ...(write.links === undefined ? {} : { links: structuredClone(write.links) }),
    } : {}) };
}

function primary(write: Mutation): boolean {
  return write.reference.kind === "work-item/meta" || write.reference.kind === "work-item/record";
}

function prepareGenerations(context: ReferenceContext, writes: WriteInput[]): { mutations: WriteInput[]; allocated: readonly OwnerIdentity[] } {
  const fresh = new Map<string, OwnerIdentity>();
  for (const write of writes) {
    const owner = write.reference.owner;
    if ((!primary(write) && write.reference.kind !== "cohort/document") || write.action !== "put" || write.expected !== null
      || owner.type === "person" || owner.uid !== undefined) continue;
    const name = ownerNameKey(owner);
    if (fresh.has(name)) continue;
    const prior = canonicalReference(context.state, write.reference).owner;
    const live = [...context.state.records.values()].some((record) => (primary({ ...write, reference: record.reference })
      || record.reference.kind === "cohort/document")
      && record.reference.owner.type !== "person" && prior.type !== "person" && record.reference.owner.type === prior.type
      && record.reference.owner.uid === prior.uid
      && (record.reference.kind === "cohort/document" || record.placement?.kind !== "completed"));
    if (live) continue;
    context.state.identities.delete(name);
    fresh.set(name, canonicalReference(context.state, write.reference, true).owner);
  }
  const mutations = writes.map((write) => {
    if (write.reference.owner.type === "person" || write.reference.owner.uid !== undefined) return write;
    const owner = fresh.get(ownerNameKey(write.reference.owner));
    return owner === undefined ? write : { ...write, reference: RecordReferenceSchema.parse({ ...write.reference, owner }) };
  });
  return { mutations, allocated: [...fresh.values()] };
}

function parseConflict(write: Extract<WriteInput, { action: "put" }>): StoreResult<ConflictRecord> {
  let value: unknown;
  try { value = JSON.parse(write.content); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return refused(malformed(write.reference, `conflict JSON: ${error.message}`));
  }
  const parsed = ConflictRecordSchema.safeParse(value);
  return parsed.success ? ok(parsed.data) : refused(malformed(write.reference, `conflict shape: ${parsed.error.message}`));
}

function targetAdmission(context: ReferenceContext, reference: WriteInput["reference"]): StoreRefusal | undefined {
  const admission = recordAdmission(context.state, reference, context.environment.identity);
  if (admission) return admission;
  const lock = surfaceLock(reference);
  if (context.state.locks.has(lock)) return {
    code: "lock-held", class: "recoverable", lock,
    condition: "Another process holds this surface's write lock past its wait.",
    remedy: { text: "Wait for the holder to release the write lock, then retry." },
  };
  return undefined;
}

function preflight(context: ReferenceContext, write: WriteInput, validatedConflicts: Map<WriteInput, ConflictRecord>): StoreRefusal | undefined {
  const admission = targetAdmission(context, write.reference);
  if (admission) return admission;
  for (const reference of write.resolves ?? []) {
    const canonical = canonicalReference(context.state, reference);
    const target = context.state.records.get(recordKey(canonical))?.reference ?? canonical;
    const refusal = targetAdmission(context, target);
    if (refusal) return refusal;
  }
  const definition = context.registry[write.reference.kind];
  if (write.action === "remove" && write.reference.kind.endsWith("/conflict-record")
    && !write.resolves?.some((conflict) => sameReference(canonicalReference(context.state, conflict), canonicalReference(context.state, write.reference)))) {
    return { ...malformed(write.reference, "Removing a conflict record requires explicitly naming it in resolves."),
      remedy: { text: "Name this conflict in resolves and remove it against its current version, or write its subject naming the conflict." } };
  }
  if (definition.writerRule === "write-once" && !definition.writerVerbs?.includes(write.provenance.verb)) {
    return malformed(write.reference, "This write-once record may only be changed by its declared writer verbs.");
  }
  if (write.action === "put") {
    const links = write.links === undefined ? undefined : LinksSchema.safeParse(write.links);
    if (links?.success === false) return malformed(write.reference,`links: ${links.error.message}`);
    if (definition.merge === "entry") {
      const seen = new Set<string>();
      for (const part of splitEntryList(write.content, entryConfig(context, write.reference)).parts) {
        if (part.kind !== "entry" || part.id === undefined) continue;
        if (seen.has(part.id)) return malformed(write.reference, `Entry ID ${part.id} occurs more than once.`);
        seen.add(part.id);
      }
    }
    const parsed = definition.parser?.(write.content);
    if (parsed?.success === false) return malformed(write.reference, parsed.error);
    if (write.reference.kind.endsWith("/conflict-record")) {
      const conflict = parseConflict(write);
      if (conflict.status === "refused") return conflict.refusal;
      validatedConflicts.set(write, conflict.result);
    }
  }
  return undefined;
}

function stale(context: ReferenceContext, write: WriteInput): boolean {
  const record = context.state.records.get(recordKey(canonicalReference(context.state, write.reference)));
  if (write.expected === null) return record !== undefined;
  if (record === undefined) return true;
  if (record.version !== write.expected && isTerminalSnapshotRepair(write, record.content)) return true;
  if (record.version !== write.expected) return write.action === "remove" || record.reference.kind !== write.reference.kind
    || context.registry[write.reference.kind].merge === "single-writer"
    || mergeBase(context, { ...write, provenance: { verb: "check", lifecycleAction: "check" } }) === undefined;
  return write.action === "put" && ["create-only", "write-once"].includes(context.registry[write.reference.kind].writerRule)
    && !isTerminalSnapshotRepair(write, record.content);
}

function placement(context: ReferenceContext, write: Extract<Mutation, { action: "put" }>, prior?: MemoryRecord): ReadPlacement | undefined {
  if (write.placement?.kind !== "completed" || write.reference.kind !== "work-item/meta") return write.placement;
  if (prior?.placement?.kind === "completed" && "sequence" in prior.placement
    && prior.placement.quarter === write.placement.quarter) return prior.placement;
  const quarter = write.placement.quarter;
  const imported = [...context.state.records.values()].flatMap((record) =>
    ["work-item/meta", "cohort/document"].includes(record.reference.kind) && record.placement?.kind === "completed" && record.placement.quarter === quarter && "sequence" in record.placement
      ? [Number(record.placement.sequence)] : []);
  const next = Math.max(context.state.archiveSequences.get(quarter) ?? 0,...imported) + 1;
  context.state.archiveSequences.set(write.placement.quarter, next);
  return { ...write.placement, sequence: ArchiveSequenceSchema.parse(String(next).padStart(2, "0")) };
}

function cohortPlacement(write: Extract<Mutation, { action: "put" }>, prior?: MemoryRecord): ReadPlacement | undefined {
  if (write.placement?.kind === "completed" && prior?.placement?.kind === "completed"
    && "closeout" in prior.placement && prior.placement.quarter === write.placement.quarter) return prior.placement;
  return write.placement ?? prior?.placement;
}

function land(context: ReferenceContext, write: WriteInput, batchId?: string, validatedConflict?: ConflictRecord): StoreResult<WriteResult> {
  let reference = canonicalReference(context.state, write.reference, true);
  const key = recordKey(reference);
  const prior = context.state.records.get(key);
  if (write.action === "remove" && prior !== undefined) reference = prior.reference;
  let content = write.action === "put" ? persistedContent(context, reference, write.content) : undefined;
  let conflicts: ConflictRecord[] = [];
  if (write.action === "put" && prior && prior.version !== write.expected) {
    const merged = mergeContents(context, reference, mergeBase(context, write)!, prior, content!);
    content = merged.content;
    conflicts = merged.conflicts;
  }
  if (content !== undefined) {
    const parsed = context.registry[reference.kind].parser?.(content);
    if (parsed?.success === false) return refused(malformed(reference, parsed.error));
  }
  const allocated = advanceMemoryState(context.state);
  const label = { actor: context.environment.actor, time: new Date(context.environment.now()).toISOString() };
  const provenance = {
    ...write.provenance, reference,
    ...(reference.owner.type === "person" || reference.owner.uid === undefined ? {} : { ownerUid: reference.owner.uid }),
    ...(batchId === undefined ? {} : { batchId }),
  };
  if (write.action === "remove") context.state.records.delete(key);
  else {
    const namedHolder = primary(write) || reference.kind === "cohort/document";
    const formerSlugs = namedHolder && write.resolves?.length ? generationAliases(context.state, reference)
      : [...(prior?.formerSlugs ?? [])];
    if (namedHolder && prior && prior.reference.owner.name !== reference.owner.name) {
      formerSlugs.push(prior.reference.owner.name);
      for (const record of context.state.records.values()) {
        if (record.reference.owner.type !== "person" && reference.owner.type !== "person"
          && record.reference.owner.uid === reference.owner.uid) {
          record.reference = RecordReferenceSchema.parse({ ...record.reference, owner: reference.owner });
        }
      }
      context.state.identities.set(ownerNameKey(reference.owner), reference.owner);
      for (const [alias, owner] of context.state.identities) {
        if (owner.type !== "person" && reference.owner.type !== "person" && owner.uid === reference.owner.uid) context.state.identities.set(alias, reference.owner);
      }
    }
    const ownerPrimary = [...context.state.records.values()].find((record) => primary({ ...write, reference: record.reference })
      && record.reference.owner.type !== "person" && reference.owner.type !== "person" && record.reference.owner.uid === reference.owner.uid);
    const selectedPlacement = write.reference.kind === "cohort/document" ? cohortPlacement(write, prior) : primary(write) ? placement(context, write, prior)
      : ["work-item", "review"].includes(familyOf(reference.kind)) ? ownerPrimary?.placement ?? prior?.placement : undefined;
    context.state.records.set(key, {
      reference, content: content!, version: allocated.version,
      formatVersion: context.registry[reference.kind].formatVersion, formerSlugs,
      ...(reference.kind === "lineage/transition" ? { terminalFormerSlugs: [...new Set([
        ...generationAliases(context.state, { ...reference, kind: "work-item/meta" }), ...prior?.terminalFormerSlugs ?? [],
      ])] } : {}),
      label,
      ...(selectedPlacement === undefined ? {} : { placement: selectedPlacement }),
      ...(write.links === undefined ? prior?.links === undefined ? {} : { links: prior.links } : { links: write.links }),
      ...(validatedConflict === undefined ? {} : { conflict: { ...validatedConflict, record: canonicalReference(context.state, validatedConflict.record) } }),
    });
  }
  for (const conflict of write.resolves ?? []) {
    const resolved = canonicalReference(context.state, conflict);
    if (context.state.records.delete(recordKey(resolved))) context.state.events.push({ id: randomUUID(), reference: resolved, stateVersion: allocated.stateVersion,
      label,
      provenance: { ...write.provenance, reference: resolved,
        ...(resolved.owner.type === "person" || resolved.owner.uid === undefined ? {} : { ownerUid: resolved.owner.uid }),
        ...(batchId === undefined ? {} : { batchId }) } });
  }
  context.state.events.push({ id: randomUUID(), reference, ...(write.action === "remove" ? {} : { version: allocated.version }), stateVersion: allocated.stateVersion, provenance, label });
  context.state.snapshots.set(allocated.stateVersion, structuredClone(context.state.records));
  const storedConflicts = storeConflicts(context, conflicts, write.provenance, batchId);
  return ok({ reference, ...(write.action === "remove" ? {} : { version: allocated.version, bytes: Buffer.byteLength(content!) }), conflicts: storedConflicts });
}

function validatePlacement(context: ReferenceContext, since: number): StoreRefusal | undefined {
  for (const record of context.state.records.values()) {
    if (record.reference.owner.type !== "work-item" || !["work-item", "review"].includes(familyOf(record.reference.kind))
      || primary({ action: "remove", reference: record.reference, expected: record.version }) || record.reference.kind.endsWith("/conflict-record")) continue;
    const ownerPrimary = [...context.state.records.values()].find((candidate) => sameOwner(candidate.reference.owner, record.reference.owner)
      && ["work-item/meta", "work-item/record"].includes(candidate.reference.kind));
    const selected = ownerPrimary?.placement ?? record.placement;
    if (!ReadPlacementSchema.safeParse(selected).success) return {
      ...malformed(record.reference, "This companion has no primary or retained placement."),
      remedy: { text: "Create its work-item primary with placement, separately or in the same atomic batch, then retry the companion write." },
    };
    record.placement = structuredClone(selected);
    // A companion-first batch has already saved its event snapshot before the primary lands.
    for (const [version, snapshot] of context.state.snapshots) {
      if (Number(version.slice("state:".length)) <= since) continue;
      const saved = snapshot.get(recordKey(record.reference));
      if (saved && saved.placement === undefined) saved.placement = structuredClone(selected);
    }
  }
  return undefined;
}

/** Land one validated version-checked mutation in the shared local namespace.
 * @param context - State, registry, identity and clock.
 * @param write - Complete caller write with provenance.
 * @returns Exact new mutation basis or an actionable refusal.
 */
export async function writeReference(context: ReferenceContext, input: WriteInput): Promise<StoreResult<WriteResult>> {
  const parsed = WriteInputSchema.safeParse(input);
  if (!parsed.success) return refused(malformedStoreInput(input, parsed.error, "write"));
  const write = detachedWrite(parsed.data);
  return withStateQueue(context.state, async () => {
    const prepared = { ...context, state: structuredClone(context.state) };
    const generations = prepareGenerations(prepared, [write]);
    const mutation = generations.mutations[0]!;
    const validatedConflicts = new Map<WriteInput, ConflictRecord>();
    const refusal = preflight(prepared, mutation, validatedConflicts);
    if (refusal) return refused(refusal);
    if (stale(prepared, mutation)) return refused(versionConflict([write.reference]));
    const landed = land(prepared, mutation, undefined, validatedConflicts.get(mutation));
    if (landed.status === "refused") return landed;
    const result = landed.result;
    assignCompletedCohorts(prepared, [mutation], context.state.counter);
    const placementRefusal = validatePlacement(prepared, context.state.counter);
    if (placementRefusal) return refused(placementRefusal);
    const identities = indexIdentities(prepared.state.records);
    if (identities.status === "refused") return identities;
    prepared.state.identities = identities.result;
    const births = proposedBirths(context, prepared, [mutation], generations.allocated);
    const checkRefusal = await checkPreparedWrites(context, prepared, [result.reference], write.provenance, [], births);
    if (checkRefusal) return refused(checkRefusal);
    Object.assign(context.state, prepared.state);
    return ok(structuredClone(result));
  });
}

/** Validate every input before publishing the batch's independently prepared namespace.
 * @param context - Shared local state and injected dependencies.
 * @param input - Mutations under one caller provenance.
 * @returns Every requested write with one shared batch ID, or no applied write.
 */
export async function batchReference(context: ReferenceContext, input: BatchInput): Promise<StoreResult<BatchResult>> {
  const parsed = BatchInputSchema.safeParse(input);
  if (!parsed.success) return refused(malformedStoreInput(input, parsed.error, "batch"));
  input = parsed.data;
  const provenance = structuredClone(input.provenance);
  const writes = input.writes.map((write) => detachedWrite({ ...write, provenance }));
  const observations = structuredClone(input.observations ?? []);
  return withStateQueue(context.state, async () => {
    const namespace = namespaceAdmission(context.state);
    if (namespace) return refused(namespace);
    for (const observation of observations) {
      const admission = recordAdmission(context.state, observation.reference, context.environment.identity);
      if (admission) return refused(admission);
    }
    const observed = await checkRecordObservations({ read: async (reading) => readReference(context, reading) }, observations);
    if (observed.status === "refused") return refused(projectionObservationRefusal(input, observed.refusal));
    const projection = await checkProjectionAdmission(createReferenceWriteBefore(context), input, context.registry, context.environment.identity);
    if (projection) return refused(projection);
    const prepared = { ...context, state: structuredClone(context.state) };
    const generations = prepareGenerations(prepared, writes), mutations = generations.mutations;
    const keys = new Set<string>();
    for (const write of mutations) {
      const key = recordKey(canonicalReference(prepared.state,write.reference));
      if (keys.has(key)) return refused(malformed(write.reference,"An atomic batch must name each canonical record at most once."));
      keys.add(key);
    }
    const validatedConflicts = new Map<WriteInput, ConflictRecord>();
    for (const write of mutations) { const refusal = preflight(prepared, write, validatedConflicts); if (refusal) return refused(refusal); }
    const conflicts = mutations.flatMap((write, index) => stale(prepared, write) ? [writes[index]!.reference] : []);
    if (conflicts.length > 0) return refused(versionConflict(conflicts));
    const batchId = randomUUID();
    const results: WriteResult[] = [];
    for (const write of mutations) {
      const landed = land(prepared, write, batchId, validatedConflicts.get(write));
      if (landed.status === "refused") return landed;
      results.push(landed.result);
    }
    assignCompletedCohorts(prepared, mutations, context.state.counter);
    const placementRefusal = validatePlacement(prepared, context.state.counter);
    if (placementRefusal) return refused(placementRefusal);
    const identities = indexIdentities(prepared.state.records);
    if (identities.status === "refused") return identities;
    prepared.state.identities = identities.result;
    const births = proposedBirths(context, prepared, mutations, generations.allocated);
    const checkRefusal = await checkPreparedWrites(context, prepared, results.map((result) => result.reference), provenance, observations, births);
    if (checkRefusal) return refused(checkRefusal);
    retainCreationReceipt(prepared, context.state.events.length, batchId, births);
    Object.assign(context.state, prepared.state);
    return ok(structuredClone({ batchId, writes: results }));
  });
}
