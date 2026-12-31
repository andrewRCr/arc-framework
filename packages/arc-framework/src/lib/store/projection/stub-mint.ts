/** Bind proposed metadata to its actual stub receipt before interpreting companion names. */
import { withProjectionEntry } from "./index-memory.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectionRootState } from "./process-state.js";
import type { ProjectionIndex, RecordEntry, RefusedMark, MintedStubReceipt } from "./index-schema.js";
import type { BacklogOwnership } from "./container-ownership.js";
import type { StoreRecord } from "../read.js";
import type { TakeInRead } from "./take-in-port.js";
import { sameReference } from "../identity.js";
import { gateRead } from "./read-gate.js";
import { gitBlobId, type ObjectFormat } from "./blob-id.js";
import { commitProjectionIndex } from "./index-file.js";
import { markStoreRefusal } from "./refusal-mark.js";
import type { StoreRefusal } from "../refusal.js";
import { createHistoryMemo } from "./base-recovery.js";
import { readProjectionProtection } from "./protection.js";

/** A minted owner and its published initial metadata obligation, or a retryable refusal. */
export type MintedProjectionOwner = { readonly kind: "minted"; readonly index: ProjectionIndex;
  readonly ownership: Extract<BacklogOwnership, { kind: "owned" }> } | MintRefusal;
/** A refusal to bind a minted stub; `readFailure` marks one resting on a store or history read that failed. */
type MintRefusal = { readonly kind: "refused"; readonly mark: RefusedMark; readonly index?: ProjectionIndex; readonly readFailure?: true };
type BoundMetadata = { readonly kind: "bound"; readonly index: ProjectionIndex; readonly record: StoreRecord } | MintRefusal;
type StubReadRoot = Pick<ProjectionRootState, "checkout"> & { readonly context: Pick<ProjectionRootState["context"], "format"> };
type MintedBasisRoot = Pick<ProjectionRootState, "store" | "checkout"> & { readonly context: Pick<ProjectionRootState["context"], "memo" | "verb"> };

/** Current generation authority and the exact content captured by its creation receipt. */
export interface MintedProjectionBasis { readonly kind: "basis"; readonly record: StoreRecord; readonly content: string }

/** Publish the exact receipt before reading its basis, then bind the meta before its triggering companion. */
export async function mintProjectionMetadata(root: ProjectionRootState, index: ProjectionIndex,
  proposed: Extract<BacklogOwnership, { kind: "prospective" }>): Promise<MintedProjectionOwner> {
  if (root.mint === undefined) return refused("This prospective stub has not yet been created.",
    `Run arc stub ${proposed.params.name} --commitment ${proposed.params.commitment} --priority ${proposed.params.priority}`
      + (proposed.params.cls === undefined ? "" : ` --class ${proposed.params.cls}`)
      + (proposed.params.cohort === undefined ? "" : ` --cohort ${proposed.params.cohort}`) + ", then retry.");
  const observed = await readProjectionStubMetadata(root, proposed.metaPath);
  if (observed.kind === "refused") return observed;
  await root.context.checkpoint?.();
  const minted = await root.mint({ store: root.store, checkout: root.checkout, params: proposed.params });
  if (minted.kind === "refused") return minted;
  root.context.onWrite?.(minted.receipt);
  const version = minted.receipt.version;
  if (version === undefined) throw new Error("A stub creation returned no version");
  const receipt: MintedStubReceipt = { reference: minted.receipt.reference, version };
  const pending = refused("The stub was created; its exact metadata basis is not yet bound.",
    `Restore access to the minted record and its creation history, then run arc save from ${root.checkout}.`);
  index = await commitProjectionIndex({ location: root.location, checkout: root.checkout, checkpoint: root.context.checkpoint,
    index: withProjectionEntry(index, proposed.metaPath, {
      kind: "ownerless", stat: observed.read.stat, refused: pending.mark, minted: receipt,
    }) });
  const bound = await bindMintedMetadata(root, index, proposed.metaPath, receipt, observed.read);
  return bound.kind === "refused" ? bound : { kind: "minted", index: bound.index,
    ownership: { kind: "owned", container: proposed.container, record: bound.record } };
}

/** Continue an accepted stub by exact receipt, without reminting or rebinding its public name. */
export async function resumeProjectionStub(root: ProjectionRootState, index: ProjectionIndex, path: string,
  receipt: MintedStubReceipt): Promise<BoundMetadata> {
  const observed = await readProjectionStubMetadata(root, path);
  return observed.kind === "refused" ? observed : bindMintedMetadata(root, index, path, receipt, observed.read);
}

/** Read settled authored metadata without creating or binding its future owner. */
export async function readProjectionStubMetadata(root: StubReadRoot, path: string): Promise<{ kind: "observed"; read: TakeInRead } | MintRefusal> {
  const absolute = join(root.checkout, path), gate = await gateRead({ path: absolute, markdown: false });
  if (gate.kind !== "read") return refused("The proposed metadata is not ready to read.",
    `Let ${path} in ${root.checkout} finish saving or restore the file, then run arc save from ${root.checkout}.`);
  return { kind: "observed", read: { stat: gate.stat, blob: gitBlobId(await readFile(absolute), root.context.format) } };
}

async function bindMintedMetadata(root: ProjectionRootState, index: ProjectionIndex, path: string,
  receipt: MintedStubReceipt, read: TakeInRead): Promise<BoundMetadata> {
  const basis = await readMintedProjectionBasis(root, receipt);
  if (basis.kind === "refused") return { ...basis, index };
  const denied = await readProjectionProtection({ store: root.store, checkout: root.checkout, identity: root.identity,
    exec: root.ports.exec, verb: root.context.verb }, receipt.reference);
  if (denied !== null) return { kind: "refused", mark: denied, index };
  const entry = mintedProjectionEntry(receipt, basis, read, root.context.format);
  root.unsent.add(path);
  const bound = await commitProjectionIndex({ location: root.location, checkout: root.checkout,
    checkpoint: root.context.checkpoint, index: withProjectionEntry(index, path, entry) });
  return { kind: "bound", index: bound, record: basis.record };
}

/** Construct the same provisional binding the writable receipt continuation will publish. */
export function mintedProjectionEntry(receipt: MintedStubReceipt, basis: MintedProjectionBasis,
  read: TakeInRead, format: ObjectFormat): RecordEntry {
  return { kind: "record", reference: basis.record.reference, stat: read.stat, written: read.blob,
    base: { blob: gitBlobId(basis.content, format), version: receipt.version }, markers: null, notices: [],
    unshown: basis.record.conflicts, protected: false, changed: true, pending: true, withheld: false, refused: null,
    persisted: null, inProgress: null, copies: [], adoption: { kind: "write-back", stub: true } };
}

/** Resolve the receipt's exact generation and version without reminting or publishing an attachment. */
export async function readMintedProjectionBasis(root: MintedBasisRoot, receipt: MintedStubReceipt): Promise<MintedProjectionBasis | MintRefusal> {
  const current = await root.store.read({ reference: receipt.reference });
  if (current.status === "refused") return refusedRead(current.refusal, root.context.verb);
  if (!sameReference(current.result.reference, receipt.reference)) return refused("The minted metadata no longer has its created role.",
    `Inspect the work item's current role and reproject or repair the metadata, then run arc save from ${root.checkout}.`);
  if (current.result.version === receipt.version) return { kind: "basis", record: current.result, content: current.result.content };
  const history = await (root.context.memo ?? createHistoryMemo(root.store)).read(receipt.reference, { version: receipt.version });
  if (history.status === "refused") return refusedRead(history.refusal, root.context.verb);
  const content = history.result.find(entry => entry.version === receipt.version)?.content;
  return content === undefined || content === null ? { ...refused("The minted metadata version is not readable.",
    `Restore the stub's creation history, then run arc save from ${root.checkout}.`), readFailure: true } : { kind: "basis", record: current.result, content };
}

/** A store or history read the basis could not complete; only an absent record is an answer rather than a failed read. */
function refusedRead(refusal: StoreRefusal, verb: MintedBasisRoot["context"]["verb"]): MintRefusal {
  return { kind: "refused", mark: markStoreRefusal(refusal, verb), ...(refusal.code === "not-found" ? {} : { readFailure: true }) };
}

function refused(reason: string, remedy: string): MintRefusal {
  return { kind: "refused", mark: { reason, remedy: { text: remedy } } };
}
