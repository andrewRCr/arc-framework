/** Project identity comes from the selected store's unique project owner, independently of code remotes. */
import { randomUUID } from "node:crypto";
import type { Store } from "./contract.js";
import type { ListingOutcome } from "./read.js";
import type { Remedy, StoreRefusal, StoreResult } from "./refusal.js";
import { RecordReferenceSchema, type OwnerIdentity, type RecordReference } from "./identity.js";

/** Actionable failure to resolve the selected project's stable identity. */
export interface ProjectIdentityUnavailable {
  status: "unavailable";
  reason: string;
  remedy: Remedy;
  refusal?: StoreRefusal;
  /** The identity was not judged: its listing could not be read or came back incomplete. */
  readFailure?: true;
}
/** Expected identity-read failure carried through a callback that returns a project ID. */
export class ProjectIdentityError extends Error {
  constructor(readonly failure: ProjectIdentityUnavailable) {
    super(`${failure.reason} ${failure.remedy.text}`);
    this.name = "ProjectIdentityError";
  }
}

/** Bind one lazy identity observation to the selected invocation and store.
 * @param store - Selected operational backend.
 * @returns A callback retaining its exact observation across checkout rebinding.
 */
export function createProjectIdentityReader(store: Pick<Store, "list">): () => Promise<string> {
  let observation: Promise<string> | undefined;
  return () => observation ??= readProjectIdentity(store);
}

/** Resolve a bound project ID while retaining expected store diagnostics for verb results.
 * @param reader - Invocation-bound project identity callback, when available.
 * @returns Stable identity or actionable expected refusal; unexpected defects still throw.
 */
export async function resolveProjectIdentity(reader?: () => Promise<string>): Promise<{ status: "ready"; id: string } | ProjectIdentityUnavailable> {
  if (reader === undefined) return unavailable("Project identity is unavailable.");
  try { return { status: "ready", id: await reader() }; }
  catch (error) { if (error instanceof ProjectIdentityError) return error.failure; throw error; }
}

async function readProjectIdentity(store: Pick<Store, "list">): Promise<string> {
  return (await readProjectIdentityBinding(store)).id;
}

/** Read the unique selected project's owner and stable ID from one complete identity observation. */
export async function readProjectIdentityBinding(store: Pick<Store, "list">): Promise<{ id: string; owner: OwnerIdentity }> {
  const binding = identityBinding(await store.list({ family: "project-registry", kind: "project-registry/identity" }));
  if (binding === null) throw new ProjectIdentityError(unavailable("Project identity record is missing.",
    "If this clone has not joined the project, run arc join to fetch its published state, then retry. Already joined? " + RESTORE_PROJECT_IDENTITY));
  return binding;
}

function identityBinding(listing: StoreResult<ListingOutcome>): { id: string; owner: OwnerIdentity } | null {
  if (listing.status === "refused") throw new ProjectIdentityError({ status: "unavailable", reason: listing.refusal.condition,
    remedy: listing.refusal.remedy, refusal: listing.refusal });
  const result = listing.result;
  if (result.status === "unreadable") throw new ProjectIdentityError({ status: "unavailable", reason: result.condition, remedy: result.remedy,
    readFailure: true });
  if (result.status === "absent") return null;
  if (result.missed || result.diagnostics.length > 0) throw new ProjectIdentityError({ ...unavailable(
    `Project identity inventory is incomplete: ${result.diagnostics.map((item) => item.condition).join("; ") || "records were missed"}.`),
    readFailure: true });
  if (result.records.length === 0) return null;
  if (result.records.length > 1) throw new ProjectIdentityError(unavailable("Project identity records are ambiguous."));
  const record = result.records[0];
  if (record === undefined || record.reference.kind !== "project-registry/identity" || record.reference.owner.type !== "project"
    || record.reference.owner.uid === undefined || record.conflicts.length > 0) {
    throw new ProjectIdentityError(unavailable("Project identity record has no unambiguous project UID."));
  }
  return { id: record.reference.owner.uid, owner: record.reference.owner };
}
/** The registry's identity record naming one project ID. */
export function projectIdentityRecord(projectId: string): { reference: RecordReference; content: string } {
  return { reference: RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project", uid: projectId } }),
    content: JSON.stringify({ projectId }) };
}

/** Mint a project ID into the registry's create-only identity record where a complete listing shows none, or keep the
 * one it holds; an incomplete or ambiguous registry refuses rather than risk a second ID.
 * @param store - The project's store.
 * @param randomId - The ID source.
 * @returns The minted or held ID.
 */
export async function mintProjectIdentity(store: Store, randomId: () => string = randomUUID):
  Promise<{ status: "minted" | "held"; id: string }> {
  const binding = identityBinding(await store.list({ family: "project-registry", kind: "project-registry/identity" }));
  if (binding !== null) return { status: "held", id: binding.id };
  const id = randomId();
  const written = await store.write({ action: "put", ...projectIdentityRecord(id), expected: null,
    provenance: { verb: "init", lifecycleAction: "create" } });
  if (written.status === "refused") {
    throw new ProjectIdentityError({ status: "unavailable", reason: written.refusal.condition, remedy: written.refusal.remedy,
      refusal: written.refusal });
  }
  return { status: "minted", id };
}

const RESTORE_PROJECT_IDENTITY = "Restore the project's unique, valid identity record from its authoritative state source, then retry.";

function unavailable(reason: string, text = RESTORE_PROJECT_IDENTITY): ProjectIdentityUnavailable {
  return { status: "unavailable", reason, remedy: { text } };
}
