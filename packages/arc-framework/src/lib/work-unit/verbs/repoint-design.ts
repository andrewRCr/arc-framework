/**
 * The event-driven `Design` repoint — the design-pointer write half of the
 * planning-stage-pointer mechanics.
 *
 * `Design` advances by event, never by a presence-scan over the artifact set: a
 * half-written spec must not repoint the field while the draft is still
 * authoritative. Two planning moments fire it, each riding an existing workflow
 * step (no new ceremony):
 *
 * - `draft-created` — `[none] → draft-<name>.md`, when a first draft is produced
 *   (conditional: a `Light` WU that drafts no design goes straight to a spec).
 * - `spec-finalized` — draft to single spec or PRD/RFC pair at `create-spec`
 *   finalization, riding the draft-retire edge. Over a store that keeps state off
 *   the branch, the same write removes the draft record, so the pointer never names
 *   a spec while the draft survives; the in-repo arm repoints only.
 *
 * `Design` is an identifier-list, so a repoint operates on the **parsed list** —
 * the draft member is swapped for the spec, layered siblings preserved — never a
 * blind whole-field overwrite. The composed value fires through the executor's
 * `writeDesignField` seam (the same write surface the stage-pointer mechanics
 * extend).
 *
 * The CLI verb spelling is provisional, pending idiomatic-alignment; the
 * invocation points (draft creation, create-spec finalization) are pinned.
 *
 * @module
 */

import { posix } from "node:path";

import { companionArtifactName, resolveArcPath } from "../../layout/index.js";
import { isSlugSafe, type Slug } from "../../kernel/schema/slug.js";
import { readWorkUnit, readOwnDraft, recordPut, batchLifecycleWrites, usesOffBranchState, workUnitMetaPath, workUnitArtifactName } from "../../store/lifecycle-write.js";
import { recordReferences, sameOwner, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../store/identity.js";
import { listRecordConflicts } from "../../store/conflict-diagnostics.js";
import { observeRecords } from "../../store/record-observations.js";
import type { Store } from "../../store/contract.js";
import type { StoreRecord } from "../../store/read.js";
import type { Mutation, RecordObservation } from "../../store/write.js";
import type { StoreRefusal, StoreResult } from "../../store/refusal.js";
import { ParsedMetaRecordSchema } from "../../active/meta-schema.js";
import { BEGIN_CURRENT_WORKFLOW_SENTINEL } from "../../active/current-workflow-consistency.js";
import { writeMetaCurrentWorkflow, writeMetaNextAction } from "../../store/kinds/meta/writers.js";
import { writeMetaDesign } from "../../store/kinds/meta/writers.js";
import type { ExecuteTransitionContext } from "../lifecycle-executor.js";

/** The executor capability the design repoint needs — nothing more. */
export type RepointDesignContext = Pick<ExecuteTransitionContext, "cwd" | "writeDesignField" | "store">;

/** The planning moment driving the repoint. */
export type RepointDesignEvent = "draft-created" | "spec-finalized";

interface SpecSelection {
  filename: string;
  key?: "spec-prd" | "spec-rfc";
}

interface StoredSpecSelection {
  records: { record: StoreRecord; filename: string }[];
  pair?: readonly SpecSelection[];
  absentSingle?: RecordReference;
}

/** The outcome of a {@link runRepointDesign} run. */
export type RepointDesignResult =
  | { status: "ok"; metaPath: string; design: string; removedDraft?: string }
  | { status: "rejected"; reason: string; refusal?: StoreRefusal };

/**
 * Repoint the named WU's `Design` for the given planning `event`, resolving the
 * new value against the current (parsed) `Design` list so layered siblings
 * survive.
 *
 * @param ctx - The executor seam carrying the design-field write.
 * @param params - The selected owner for store writes or a slug for in-repo writes, the planning event, and the
 *   parsed in-repo `Design` list.
 * @returns `ok` with the written meta path and composed `Design` value, or `rejected` with a reason.
 */
export async function runRepointDesign(
  ctx: RepointDesignContext,
  params: ({ owner: OwnerIdentity } | { name: string }) & {
    event: RepointDesignEvent; currentDesign?: string[]; auditedDraftVersion?: RecordVersion | null;
  },
): Promise<RepointDesignResult> {
  const name = ("owner" in params ? params.owner.name : params.name).trim();
  if (name === "") {
    return { status: "rejected", reason: "A design-unit name is required to repoint `Design`." };
  }
  // `name` flows straight into the meta path and the draft/spec refs below, so
  // reject anything but a slug before it can escape `.arc/active/`.
  if (!isSlugSafe(name)) {
    return {
      status: "rejected",
      reason: "`repoint-design` requires a slug-safe name (`[a-z0-9-]`, no path separators or dot segments).",
    };
  }

  if (ctx.store !== undefined && usesOffBranchState(ctx.store)) {
    if (!("owner" in params)) throw new Error("A store repoint requires a selected design-unit owner");
    return repointThroughStore(ctx.cwd, ctx.store, params.owner, params.event, params.auditedDraftVersion);
  }
  if (params.auditedDraftVersion !== undefined) {
    if (ctx.store === undefined || !("owner" in params)) {
      return { status: "rejected", reason: "Use the selected design unit's ARC checkout to verify the audited draft version." };
    }
    const audit = await readRepointDraftAudit(ctx.store, params.owner);
    if (audit.status === "refused") return rejected(audit.refusal);
    if ((audit.result?.version ?? null) !== params.auditedDraftVersion) {
      return rejected(draftAuditMismatch(recordReferences["work-item/draft"](params.owner)));
    }
  }
  return repointInRepo(ctx, name, params.event, params.currentDesign);
}

async function repointInRepo(ctx: RepointDesignContext, name: Slug, event: RepointDesignEvent,
  current: string[] = []): Promise<RepointDesignResult> {
  const placement = { kind: "active", scope: { kind: "project" } } as const;
  const draftRef = posix.basename(resolveArcPath({ kind: "work-unit-artifact", placement, slug: name, artifact: "draft" }));
  const specRef = posix.basename(resolveArcPath({ kind: "work-unit-artifact", placement, slug: name, artifact: "spec" }));
  const pair = event === "spec-finalized" ? selectedSpecPair(current, name) : undefined;
  const next = repointedDesign(current, draftRef, specRef, event, pair);

  const design = next.length === 0 ? "[none]" : next.join(", ");
  const metaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement,
    slug: name,
    artifact: "meta",
  });
  await ctx.writeDesignField(metaPath, design);
  return { status: "ok", metaPath, design };
}

async function repointThroughStore(cwd: string, store: Store, owner: OwnerIdentity, event: RepointDesignEvent,
  auditedDraftVersion?: RecordVersion | null): Promise<RepointDesignResult> {
  const read = await readRepointSubject(store, owner);
  if (read.status === "refused") return rejected(read.refusal);
  const record = read.result;
  const fields = ParsedMetaRecordSchema.parse(record.fields);
  // A draft names the design only while the unit plans; activation retires it.
  if (event === "draft-created" && fields.state !== "Planning") {
    return { status: "rejected", reason: `\`${owner.name}\` is not in Planning (state: ${fields.state}), so a draft can no `
      + "longer become its design; `arc repoint-design draft-created` runs only while a design unit plans." };
  }
  const name = record.reference.owner.name;
  const draft = workUnitArtifactName(name, "draft"), spec = workUnitArtifactName(name, "spec");
  const finalization = event === "spec-finalized"
    ? await readFinalizationRecords(store, record, draft, spec, fields, auditedDraftVersion)
    : undefined;
  if (finalization?.status === "refused") return rejected(finalization.refusal);
  const pair = finalization?.result.pair;
  const next = repointedDesign(fields.design, draft, spec, event, pair);
  let content = writeMetaDesign(record.content, next);
  // Replaying after finalization leaves the planning checkpoint later work has moved.
  const shouldAdvance = pair === undefined ? !fields.design.includes(spec) : fields.currentWorkflow === "create-spec";
  if (event === "spec-finalized" && fields.state === "Planning" && shouldAdvance) {
    content = writeMetaNextAction(writeMetaCurrentWorkflow(content, "generate-tasks"), BEGIN_CURRENT_WORKFLOW_SENTINEL);
  }
  const metaPath = await workUnitMetaPath(cwd, record);
  const retired = finalization?.result.draft;
  const writes: Mutation[] = [recordPut(record, { content })];
  if (retired !== undefined) writes.push({ action: "remove", reference: retired.reference, expected: retired.version });
  const written = await batchLifecycleWrites(store, writes, { verb: "repoint-design", lifecycleAction: event },
    finalization?.result.observations ?? []);
  if (written.status === "refused") return rejected(repointWriteRefusal(written.refusal, name, event, auditedDraftVersion));
  return { status: "ok", metaPath, design: next.length === 0 ? "[none]" : next.join(", "),
    ...(retired === undefined ? {} : { removedDraft: draft }) };
}

async function readRepointSubject(store: Store, owner: OwnerIdentity): Promise<StoreResult<StoreRecord>> {
  const lookup = await store.lookup({ kind: "slug", slug: owner.name });
  if (lookup.status === "refused") return lookup;
  const actual = lookup.result.reference;
  if (!sameOwner(actual.owner, owner)) {
    return { status: "refused", refusal: { code: "identity-mismatch", class: "recoverable",
      expected: recordReferences["work-item/meta"](owner), actual,
      condition: `The name \`${owner.name}\` now resolves to a different owner than this checkout selected.`,
      remedy: { argv: ["arc", "locus"],
        text: "Verify the checkout binding and retry from the intended design unit's checkout." },
    } };
  }
  const selected = await readWorkUnit(store, owner.name, owner);
  if (selected.status === "refused" || selected.result.placement?.kind === "active") return selected;
  return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [selected.result.reference],
    condition: `Design unit \`${owner.name}\` is no longer active.`,
    remedy: { text: "Select an active design unit before retrying the repoint." } } };
}

/** Read the draft content and its version from the same stored record. */
export async function readRepointDraftAudit(store: Store, owner: OwnerIdentity): Promise<StoreResult<Pick<StoreRecord, "content" | "version"> | null>> {
  const meta = await readRepointSubject(store, owner);
  if (meta.status === "refused") return meta;
  const draft = await readOwnDraft(store, meta.result);
  if (draft === undefined) return { status: "ok", result: null };
  if (draft.status === "refused") return draft;
  const { content, version, conflicts, reference } = draft.result;
  if (conflicts.length > 0) return { status: "refused",
    refusal: designConflictRefusal(reference, [{ record: draft.result, filename: workUnitArtifactName(owner.name, "draft") }]) };
  return { status: "ok", result: { content, version } };
}

/** Check the selected spec records and draft, then hold their versions and conflict sets through finalization. */
async function readFinalizationRecords(
  store: Store, meta: StoreRecord, draftName: string, specName: string, fields: ReturnType<typeof ParsedMetaRecordSchema.parse>,
  auditedDraftVersion?: RecordVersion | null,
): Promise<StoreResult<{
  draft?: StoreRecord; pair?: readonly SpecSelection[]; observations: RecordObservation[];
}>> {
  const retired = await readOwnDraft(store, meta);
  if (retired?.status === "refused") return retired;
  const draftReference = recordReferences["work-item/draft"](meta.reference.owner);
  if (auditedDraftVersion !== undefined && (retired?.result.version ?? null) !== auditedDraftVersion) {
    return { status: "refused", refusal: draftAuditMismatch(draftReference) };
  }
  const specs = await readFinalizationSpecs(store, meta, specName, fields);
  if (specs.status === "refused") return specs;
  const { records, pair, absentSingle } = specs.result;
  const design = retired === undefined ? records : [{ record: retired.result, filename: draftName }, ...records];
  const conflicted = design.filter(each => each.record.conflicts.length > 0);
  const [first] = conflicted;
  if (first !== undefined) return { status: "refused", refusal: designConflictRefusal(first.record.reference, conflicted) };
  const observations = observeRecords(design.map(({ record }) => record));
  if (retired === undefined) observations.push({ reference: draftReference, expected: null });
  if (absentSingle !== undefined) observations.push({ reference: absentSingle, expected: null });
  return { status: "ok", result: { ...(retired === undefined ? {} : { draft: retired.result }), pair, observations } };
}

/** Finalize the selected pair on replay, or recognize it at create-spec when the own single spec is absent. */
async function readFinalizationSpecs(
  store: Store, meta: StoreRecord, specName: string, fields: ReturnType<typeof ParsedMetaRecordSchema.parse>,
): Promise<StoreResult<StoredSpecSelection>> {
  const name = meta.reference.owner.name;
  const namedPair = selectedSpecPair(fields.design, name);
  if (namedPair !== undefined) return readStoredPair(store, meta, namedPair);
  const single = await readStoredSpec(store, meta, { filename: specName });
  if (single.status === "ok") return { status: "ok", result: { records: [{ record: single.result, filename: specName }] } };
  if (single.refusal.code !== "not-found" || fields.state !== "Planning" || fields.currentWorkflow !== "create-spec") return single;
  return readStoredPair(store, meta, pairedSpecs(name), single);
}

async function readStoredPair(
  store: Store, meta: StoreRecord, pair: readonly SpecSelection[],
  absentSingle?: Extract<StoreResult<StoreRecord>, { status: "refused" }>,
): Promise<StoreResult<StoredSpecSelection>> {
  const reads = await Promise.all(pair.map(async (member) => ({ member, read: await readStoredSpec(store, meta, member) })));
  const records: StoredSpecSelection["records"] = [];
  let missing: Extract<StoreResult<StoreRecord>, { status: "refused" }> | undefined;
  for (const { member, read } of reads) {
    if (read.status === "ok") records.push({ record: read.result, filename: member.filename });
    else {
      if (read.refusal.code !== "not-found") return read;
      missing ??= read;
    }
  }
  if (records.length === 0 && absentSingle !== undefined) return absentSingle;
  if (missing !== undefined) return missing;
  return { status: "ok", result: { records, pair,
    ...(absentSingle === undefined ? {} : { absentSingle: recordReferences["work-item/spec"](meta.reference.owner) }),
  } };
}

/** Name each conflicted design record and its resolve step; an observation only proves its conflict set did not change. */
function designConflictRefusal(reference: RecordReference, conflicted: readonly { record: StoreRecord; filename: string }[]): StoreRefusal {
  const files = conflicted.map(each => `\`${each.filename}\``).join(" and ");
  return { code: "record-malformed", class: "recoverable", reference, rule: "repoint-design.design-conflict",
    condition: `${files} ${conflicted.length === 1 ? "has" : "have"} unresolved conflicts. `
      + listRecordConflicts(conflicted.flatMap(each => each.record.conflicts)),
    remedy: { argv: ["arc", "save"], text: `Resolve the conflict blocks in ${files} in place, delete their markers and `
      + `resolve-by-hand line, and run \`arc save\` in the design unit's checkout. Then rerun \`arc repoint-design spec-finalized ${reference.owner.name}\`.` } };
}

async function readStoredSpec(store: Store, meta: StoreRecord, { filename, key }: SpecSelection): Promise<StoreResult<StoreRecord>> {
  const owner = meta.reference.owner;
  const reference = key === undefined ? recordReferences["work-item/spec"](owner) : recordReferences["work-item/companion"](owner, key);
  const read = await store.read({ reference });
  if (read.status === "refused" && read.refusal.code === "not-found") {
    return { status: "refused", refusal: { ...read.refusal,
      condition: `No stored spec \`${filename}\` exists for this design unit.`,
      remedy: { argv: ["arc", "save"], text: `Save the spec from the design unit's checkout, then rerun \`arc repoint-design spec-finalized ${owner.name}\`.` },
    } };
  }
  return read;
}

function auditDraftRemedy(name: string) {
  return { argv: ["arc", "repoint-design", "spec-finalized", "--audit-draft", name],
    text: `Audit the current stored draft and check it against the spec. Then rerun \`arc repoint-design spec-finalized ${name}\` with `
      + "`--audited-draft-version` set to the new version, or `absent` if there is no draft." };
}

function draftAuditMismatch(reference: RecordReference): StoreRefusal {
  const filename = workUnitArtifactName(reference.owner.name, "draft");
  return { code: "version-conflict", class: "recoverable", records: [reference],
    condition: `The stored draft state for \`${filename}\` differs from the audit.`, remedy: auditDraftRemedy(reference.owner.name) };
}

function repointWriteRefusal(refusal: StoreRefusal, name: string, event: RepointDesignEvent,
  auditedDraftVersion?: RecordVersion | null): StoreRefusal {
  if (event !== "spec-finalized" || refusal.code !== "version-conflict") return refusal;
  if (auditedDraftVersion !== undefined) return { ...refusal, remedy: auditDraftRemedy(name) };
  return { ...refusal, remedy: { argv: ["arc", "status", "--json"],
    text: "Inspect the current design unit, review its stored design again, "
      + `then rerun \`arc repoint-design spec-finalized ${name}\`.`,
  } };
}

function rejected(refusal: StoreRefusal): RepointDesignResult {
  return { status: "rejected", reason: refusal.condition, refusal };
}

function selectedSpecPair(current: readonly string[], name: string): SpecSelection[] | undefined {
  const members = pairedSpecs(name);
  return members.every(({ filename }) => current.includes(filename)) ? members : undefined;
}

function pairedSpecs(name: string): SpecSelection[] {
  return (["spec-prd", "spec-rfc"] as const).map((key) => ({ key, filename: companionArtifactName(name, key) }));
}

function repointedDesign(
  current: readonly string[], draft: string, spec: string, event: RepointDesignEvent, pair?: readonly SpecSelection[],
): string[] {
  if (pair !== undefined) {
    const filenames = pair.map(({ filename }) => filename);
    return [...new Set([...current.filter((entry) => entry !== draft && entry !== spec), ...filenames])];
  }
  const target = event === "draft-created" ? draft : spec, superseded = event === "draft-created" ? spec : draft;
  const swapped = current.map((entry) => entry === superseded ? target : entry);
  return [...new Set(swapped.includes(target) ? swapped : [...swapped, target])];
}
