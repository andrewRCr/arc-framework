/** Shared local lifecycle subject selection with evidence retained for each reader's policy. */
import { renderInFlightWarning } from "../git/in-flight-derivation.js";
import { readdir, readFile } from "node:fs/promises";
import type { GitExec } from "../git/index.js";
import type { Store } from "./contract.js";
import type { StoreRecord } from "./read.js";
import type { StoreRefusal, StoreResult } from "./refusal.js";
import { buildLifecycleViewIndex, readLifecycleView } from "./lifecycle-view.js";
import { readWorkUnit, usesOffBranchState } from "./lifecycle-write.js";
import { isComposedLifecycleSlugIndeterminate, resolveCallerComposedLifecycleIndex, type ComposedLifecycleIndexResult } from "../work-unit/composed-lifecycle-index.js";
import { resolveSlugQuery, type SlugStateQuery } from "../work-unit/lifecycle-query.js";

type StoreView = Extract<Awaited<ReturnType<typeof readLifecycleView>>, { status: "ok" }>["result"];
/** Selected query plus the provenance needed for presentation or launch admission. */
export type LifecycleSubjectSelection =
  | { backend: "legacy"; query: SlugStateQuery; indeterminateReason: string | null; composed: ComposedLifecycleIndexResult }
  | { backend: "store"; query: SlugStateQuery; view: StoreView; record: Awaited<ReturnType<typeof readWorkUnit>> };
/** Request-bound acquisition context; selection never refreshes the Store. */
export interface LifecycleSubjectReadContext { cwd: string; exec: GitExec; identity: string | null; store?: Store }

/** Read a subject through the selected backend without interpreting its state as launch permission. */
export async function resolveLifecycleSubject(context: LifecycleSubjectReadContext, slug: string,
  acquisitionPolicy: "local" | "passive-live" = "local"): Promise<StoreResult<LifecycleSubjectSelection>> {
  if (context.store !== undefined && usesOffBranchState(context.store)) return readStoreSubject(context.cwd, context.store, slug);
  const composed = await resolveCallerComposedLifecycleIndex({ ...context, acquisitionPolicy,
    fs: { readdir: path => readdir(path, { withFileTypes: true }), readFile: path => readFile(path, "utf8") } });
  const indeterminateReason = isComposedLifecycleSlugIndeterminate(composed, slug)
    ? composed.qualityFacts.warnings.map(renderInFlightWarning).join("\n") || `Lifecycle evidence for '${slug}' is indeterminate.` : null;
  return { status: "ok", result: { backend: "legacy", indeterminateReason, query: resolveSlugQuery(composed.index, slug), composed } };
}

async function readStoreSubject(checkoutRoot: string, store: Store, slug: string): Promise<StoreResult<LifecycleSubjectSelection>> {
  const view = await readLifecycleView(checkoutRoot, store);
  if (view.status === "refused") return view;
  const record = await readWorkUnit(store, slug);
  if (record.status === "refused" && record.refusal.code !== "not-found") return record;
  if (record.status === "ok" && record.result.conflicts.length > 0) return { status: "refused", refusal: conflictRefusal(record.result) };
  return { status: "ok", result: { backend: "store", view: view.result, record,
    query: resolveSlugQuery(view.result.index, record.status === "ok" ? record.result.reference.owner.name : slug) } };
}

/**
 * read the exact design unit a UID names. its own entry answers the query, because its slug can select another unit or,
 * while a live unit formerly held it, none.
 * @param checkoutRoot - checkout whose artifact paths the view carries
 * @param store - selected operational store
 * @param uid - lowercase design-unit UID
 * @returns the selected unit, or a refusal when no readable unit has the UID
 */
export async function resolveLifecycleSubjectByUid(checkoutRoot: string, store: Store, uid: string): Promise<StoreResult<LifecycleSubjectSelection>> {
  const view = await readLifecycleView(checkoutRoot, store);
  if (view.status === "refused") return view;
  const { entries, index, listing } = view.result;
  const entry = entries.find(({ reference: { owner } }) => owner.type !== "person" && owner.uid === uid);
  if (entry === undefined) return { status: "refused", refusal: unselectedUid(uid, listing) };
  const record = await store.read({ reference: entry.reference });
  if (record.status === "refused") return record;
  if (record.result.conflicts.length > 0) return { status: "refused", refusal: conflictRefusal(record.result) };
  const exact = new Map([...index, ...await buildLifecycleViewIndex(checkoutRoot, [entry])]);
  return { status: "ok", result: { backend: "store", view: view.result, record, query: resolveSlugQuery(exact, entry.reference.owner.name) } };
}

function conflictRefusal(record: StoreRecord): StoreRefusal {
  return { code: "record-malformed", class: "recoverable", reference: record.reference, rule: "lifecycle.meta-conflict",
    condition: "The named design-unit primary has unresolved conflicts: "
      + `${record.conflicts.map(reference => JSON.stringify(reference)).join(", ")}.`,
    remedy: { text: "Resolve the named conflict records, then retry this status query." } };
}

/** refuse a UID no readable unit has; an unreadable record can be the one it names, so each listing defect is reported */
function unselectedUid(uid: string, listing: StoreView["listing"]): StoreRefusal {
  const defects = listing.status === "unreadable" ? [listing] : listing.status === "complete" ? listing.diagnostics : [];
  const refusal = { code: "not-found", class: "recoverable", uid } as const;
  return defects.length === 0
    ? { ...refusal, condition: `UID ${uid} does not select a design unit.`, remedy: { text: `Pull store state or check UID ${uid}, then retry.` } }
    : { ...refusal, condition: `UID ${uid} does not select a design unit ARC can read. ${defects.map(defect => defect.condition).join(" ")}`,
      remedy: { text: defects.map(defect => defect.remedy.text).join(" ") } };
}
