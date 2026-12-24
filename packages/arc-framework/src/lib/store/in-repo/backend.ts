/** Registry-directed adapter over the checkout's operational records. */

import { ArcError } from "../../kernel/errors.js";
import type { Store } from "../contract.js";
import type { StorePorts } from "../ports.js";
import { createInRepoContext } from "./context.js";
import { readTracked } from "./read.js";
import { runOperation, notFound, unsupported, refuse } from "./refusals.js";
import { stateVersion, trackedHistory, trackedChanges } from "./history.js";
import { lookupTracked } from "./lookup.js";
import { listTracked } from "./list.js";
import type { ListInput, ListingOutcome } from "../read.js";
import { writeTracked, batchTracked } from "./write.js";
import { WriteInputSchema, BatchInputSchema, type WriteInput, type WriteResult, type BatchInput, type BatchResult } from "../write.js";
import { malformedChangesLimit, malformedStoreInput } from "../malformed-input.js";
import { storeImported, storeImportedRefusal } from "../store-imported.js";
import type { InRepoContext } from "./context.js";
import type { ReadInput, StoreRecord } from "../read.js";
import type { LookupInput, LookupResult } from "../lookup.js";
import { sameReference, type RecordReference } from "../identity.js";
import type { HistoryEntry } from "../contract.js";

/** Assemble the substrate operations without observing their dependencies.
 * @param ports - The composition point's explicit dependencies.
 * @returns A store whose operations acquire only the dependencies they need.
 */
export function createInRepoBackend(ports: StorePorts): Store {
  const context = createInRepoContext(ports);
  return {
    capabilities: { stateOffBranch: false },
    read: (input) => runOperation(() => dispatchedRead(context, input)),
    list: (input) => runOperation(() => dispatchedList(context, input)),
    write: (input) => runOperation(async () => { await refuseIfImported(context); return dispatchedWrite(context, input); }),
    batch: (input) => runOperation(async () => { await refuseIfImported(context); return dispatchedBatch(context, input); }),
    version: () => runOperation(() => stateVersion(context)),
    history: (input) => runOperation(() => dispatchedHistory(context, input)),
    changes: (input) => runOperation(async () => {
      const malformed = malformedChangesLimit(input.limit);
      return malformed ? refuse(malformed) : trackedChanges(context, input);
    }),
    lookup: (input) => runOperation(() => dispatchedLookup(context, input)),
    openWork: () => runOperation(() => unsupported("open-work",
      "The interim backend cannot return every open item in one read", "Look each name up, or use an off-branch backend.")),
    pastRemovals: () => runOperation(() => unsupported("past-removals",
      "The interim backend records no reason for a removal", "Read the list file's own history, or use an off-branch backend.")),
    pastVersion: () => runOperation(() => unsupported("past-version",
      "The interim backend cannot find a record's version by its time", "Read the file's own history, or use an off-branch backend.")),
    push: () => runOperation(async () => { await refuseIfImported(context); return (await import("./sync.js")).pushInRepo(context); }),
    pull: () => runOperation(async () => { await refuseIfImported(context); return (await import("./pull.js")).pullInRepo(context); }),
    maintain: () => Promise.resolve({ status: "ok", result: { measurements: null } }),
  };
}
/** Writes and synchronization refuse once the repository's store has been imported; reads stay open. */
async function refuseIfImported(context: InRepoContext): Promise<void> {
  if (await storeImported(context.ports.checkoutRoot, context.ports.exec)) refuse(storeImportedRefusal());
}
async function dispatchedWrite(context: InRepoContext, input: WriteInput): Promise<WriteResult> {
  const parsed = WriteInputSchema.safeParse(input);
  if (!parsed.success) return refuse(malformedStoreInput(input, parsed.error, "write"));
  input = parsed.data;
  const home = context.registry[input.reference.kind].inRepo.substrate;
  if (home === "personal") return (await import("./personal-write.js")).writePersonal(context, input);
  if (home === "transient-identity") return (await import("./transient-write.js")).writeTransient(context, input);
  return writeTracked(context, input);
}
async function dispatchedBatch(context: InRepoContext, input: BatchInput): Promise<BatchResult> {
  const parsed = BatchInputSchema.safeParse(input);
  if (!parsed.success) return refuse(malformedStoreInput(input, parsed.error, "batch"));
  input = parsed.data;
  if (input.projectionAdmission !== undefined) return unsupported("projection-admission",
    "The interim backend cannot replay prepared projection decisions inside atomic admission",
    "Use an off-branch backend serving prepared projection admission; keep the projection disabled on the interim backend.");
  if ((input.observations?.length ?? 0) > 0) return unsupported("batch-observations",
    "The interim backend cannot admit read observations atomically with a batch",
    "Use a backend serving atomic batch observations; keep using the existing verb before the storage cutover.");
  const homes = new Set(input.writes.map((write) => context.registry[write.reference.kind].inRepo.substrate));
  if (homes.has("none")) return unsupported("unhomed-kind", "A requested kind has no home before the flip", "Keep using the existing verb for this record until it is rerouted.");
  if (homes.size > 1) return unsupported("cross-substrate-batch", "This batch spans the interim substrates",
    "Split the batch by substrate and use a backend currently serving each one, preserving the verb's existing order and idempotent retries.");
  if (homes.has("personal")) return (await import("./personal-write.js")).batchPersonal(context, input);
  if (homes.has("transient-identity")) return (await import("./transient-write.js")).batchTransient(context, input);
  if (!homes.has("tracked")) throw new ArcError("This batch substrate is not implemented", "store.not-implemented");
  return batchTracked(context, input);
}
async function dispatchedList(context: InRepoContext, input: ListInput): Promise<ListingOutcome> {
  if (input.family === "work-item" && input.kind === undefined) return unsupported("work-item-kind-required",
    "The interim work-item substrates must be listed one kind at a time", "List each work-item kind separately.");
  if (input.kind !== undefined) {
    const home = context.registry[input.kind].inRepo.substrate;
    if (home === "none") return { status: "absent", ...(input.asOf === undefined ? {} : { asOf: input.asOf }) };
    if (home === "personal") return (await import("./personal.js")).listPersonal(context, input);
    if (home === "transient-identity") return (await import("./transient-read.js")).listTransient(context, input);
  }
  if (input.kind === undefined && input.family === "personal") return (await import("./personal.js")).listPersonal(context, input);
  if (input.kind === undefined && input.family === "claims") return (await import("./transient-read.js")).listTransient(context, input);
  return listTracked(context, input);
}
async function dispatchedRead(context: InRepoContext, input: ReadInput): Promise<StoreRecord> {
  const home = context.registry[input.reference.kind].inRepo.substrate;
  if (home === "none") return notFound(input.reference);
  if (home !== "tracked") {
    if (home === "personal") return (await import("./personal.js")).readPersonal(context, input);
    return (await import("./transient-read.js")).readTransient(context, input);
  }
  return readTracked(context, input);
}
async function dispatchedHistory(context: InRepoContext, input: { reference: RecordReference }): Promise<HistoryEntry[]> {
  if (context.registry[input.reference.kind].inRepo.substrate === "transient-identity") {
    return (await import("./transient-history.js")).transientHistory(context, input);
  }
  return trackedHistory(context, input);
}
async function dispatchedLookup(context: InRepoContext, input: LookupInput): Promise<LookupResult> {
  if (input.kind === "slug") return lookupSlugAcrossSubstrates(context, input);
  if ((input.kind === "claim" && input.claim.kind !== "work-unit") || input.kind === "ref") {
    const found = await (await import("./transient-lookup.js")).lookupTransient(context, input);
    if (found !== null) return found;
  }
  return lookupTracked(context, input);
}

async function lookupSlugAcrossSubstrates(context: InRepoContext, input: Extract<LookupInput, { kind: "slug" }>): Promise<LookupResult> {
  const transient = await (await import("./transient-lookup.js")).lookupTransient(context, input);
  if (transient === null) return lookupTracked(context, input);
  const tracked = await runOperation(() => lookupTracked(context, input));
  const candidates = [transient.reference];
  if (tracked.status === "ok") candidates.push(tracked.result.reference);
  else if (tracked.refusal.code === "ambiguous-match") candidates.push(...tracked.refusal.candidates);
  else if (tracked.refusal.code === "not-found") return transient;
  else return refuse(tracked.refusal);
  const distinct = candidates.filter((candidate, index) => !candidates.slice(0, index)
    .some((previous) => sameReference(previous, candidate)));
  if (distinct.length === 1) return transient;
  return refuse({ code: "ambiguous-match", class: "recoverable", candidates: distinct,
    condition: "The slug identifies distinct work-item records across local substrates.",
    remedy: { text: "Use a kind-specific checkout claim or branch ref, then retry lookup." } });
}
