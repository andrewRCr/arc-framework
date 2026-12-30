/** Stored-key admission and owner-form checks for ref records. */

import { RecordReferenceSchema, sameReference, type RecordReference } from "../identity.js";
import { expandStoredPath, type StoredRecordHome } from "../stored-path.js";
import { isSlugSafe } from "../../kernel/schema/slug.js";
import { isWellFormedUnicode } from "../../kernel/canonical/unicode.js";
import { IDENTITY_STATUS_FILENAME } from "../../user-surfaces.js";
import type { RefBackendContext } from "./context.js";
import type { StoreRefusal } from "../refusal.js";
import { unreadRecordRemedy } from "../unread-record-remedy.js";
import { decodeStoredReference, fixedStoredPathKind } from "./path-decode.js";
import { isOwnerMetadataName } from "./metadata-filename.js";

type KeyContext = Pick<RefBackendContext, "registry">;

/** A captured or proposed record path; undecodable stored entries still reserve their tree names. */
export interface RefPathNeighbor { home: Pick<StoredRecordHome, "ref" | "path">; reference?: RecordReference }

/** Two entries that cannot coexist in one Git tree, including duplicate full paths. */
export interface RefPathCollision { path: string; other: string }

/** Establish equality or a file/directory prefix overlap before entries are reduced into maps. */
export function findRefPathCollision(paths: Iterable<string>): RefPathCollision | undefined {
  const seen = new Set<string>(), descendants = new Map<string, string>();
  for (const path of paths) {
    if (seen.has(path)) return { path, other: path };
    const child = descendants.get(path);
    if (child !== undefined) return { path, other: child };
    const parts = path.split("/");
    parts.pop();
    let prefix = "";
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      if (seen.has(prefix)) return { path, other: prefix };
      descendants.set(prefix, path);
    }
    seen.add(path);
  }
  return undefined;
}

/** Check the stored tree and, for personal state, its identity-suffix-free logical namespace. */
export function findRefNamespaceCollision(ref: string, paths: Iterable<string>): RefPathCollision | undefined {
  const stored = [...paths], physical = findRefPathCollision(stored);
  if (physical) return physical;
  const person = /^refs\/arc\/user\/([^/]+)\/personal$/u.exec(ref)?.[1];
  return person ? findRefPathCollision(stored.map(path => personalCollisionPath(person, path))) : undefined;
}

/** Refuse a path that would require one tree entry to be both a file and a folder or another record. */
export function checkRefPathCollision(reference: RecordReference, home: RefPathNeighbor["home"], neighbors: readonly RefPathNeighbor[]): StoreRefusal | undefined {
  for (const neighbor of neighbors) {
    if (neighbor.home.ref !== home.ref) continue;
    const other = neighbor.home.path;
    if (other === home.path && neighbor.reference && sameReference(reference, neighbor.reference)) continue;
    if (findRefNamespaceCollision(home.ref, [home.path, other])) {
      return pathCollisionRefusal(reference, home, neighbor);
    }
  }
  return undefined;
}

function pathCollisionRefusal(reference: RecordReference, home: RefPathNeighbor["home"], neighbor: RefPathNeighbor): StoreRefusal {
  const record = neighbor.reference ? `${neighbor.reference.kind} ${JSON.stringify(neighbor.reference.key)}` : "stored entry";
  return unsupportedKey(reference, `The path ${home.path} collides with ${record} at ${neighbor.home.path}`);
}

function personalCollisionPath(person: string, path: string): string {
  const suffix = `.${person}`;
  return path.endsWith(suffix) ? path.slice(0, -suffix.length) : path;
}

/** Check proposed puts together; unresolved owner names remain separate until canonical resolution. */
export function checkRefBatchPaths(references: readonly RecordReference[], registry: RefBackendContext["registry"]): StoreRefusal | undefined {
  const groups = new Map<string, Map<string, BatchPath>>();
  for (const reference of references) {
    const home = refKeyHome(reference, registry);
    const owner = reference.owner;
    const unresolved = (owner.type === "work-item" || owner.type === "cohort") && owner.uid === undefined;
    const key = unresolved ? `${home.ref}:${owner.type}:${owner.name}` : home.ref;
    let group = groups.get(key);
    if (!group) { group = new Map(); groups.set(key, group); }
    const previous = group.get(home.path);
    if (previous && sameReference(reference, previous.reference)) continue;
    if (previous) return pathCollisionRefusal(reference, home, previous);
    group.set(home.path, { reference, home });
  }
  for (const [ref, group] of groups) {
    const collision = findRefNamespaceCollision(ref, group.keys());
    if (!collision) continue;
    const [record, other] = batchCollisionRows(ref, group, collision);
    return pathCollisionRefusal(record.reference, record.home, other);
  }
  return undefined;
}

type BatchPath = RefPathNeighbor & { reference: RecordReference };

function batchCollisionRows(ref: string, group: ReadonlyMap<string, BatchPath>, collision: RefPathCollision): [BatchPath, BatchPath] {
  const first = group.get(collision.path), other = group.get(collision.other);
  if (first && other && first !== other) return [first, other];
  const person = /^refs\/arc\/user\/([^/]+)\/personal$/u.exec(ref)?.[1];
  if (!person) throw new Error("A stored path collision did not name two proposed paths");
  const rows = [...group.values()];
  const logicalFirst = rows.find(row => personalCollisionPath(person, row.home.path) === collision.path);
  const logicalOther = rows.find(row => row !== logicalFirst && personalCollisionPath(person, row.home.path) === collision.other);
  if (!logicalFirst || !logicalOther) throw new Error("A logical path collision did not name two proposed paths");
  return [logicalFirst, logicalOther];
}

/** refuse a kind this build lacks: a checkout's index is read without its schema, so a newer build's entry can name one */
export function checkRecordKind(reference: RecordReference, registry: Readonly<Record<string, unknown>>): StoreRefusal | undefined {
  return Object.hasOwn(registry, reference.kind) ? undefined : { code: "record-malformed", class: "recoverable", reference, rule: "store.kind",
    condition: `This build has no ${reference.kind as string} record kind.`, remedy: { text: unreadRecordRemedy() } };
}

/** Admit a key; defer owner-dependent companion aliases until the stored owner is resolved. */
export function checkRefKey(reference: RecordReference, registry: RefBackendContext["registry"], ownerResolved = true): StoreRefusal | undefined {
  const unknown = checkRecordKind(reference, registry);
  if (unknown) return unknown;
  const malformed = malformedKeyProblem(reference, registry);
  if (malformed) return { code: "record-malformed", class: "recoverable", reference, rule: "store.key", condition: malformed.condition,
    remedy: { text: malformed.kind === "reserved-internal-path"
      ? "Keep private files outside the repository. The identity root's .internal/ is reserved for ARC."
      : "Choose a well-formed stored key without control characters or excluded machine-local or derived paths, using one segment for an ID or activity, then retry." } };
  if (!registry[reference.kind].ref) return unsupportedKey(reference, `No ref home is declared for ${reference.kind}`);
  const resolved = pathPrototype(reference);
  const home = expandStoredPath(resolved, { registry });
  const problem = storedKeyProblem({ registry }, resolved, home.path, ownerResolved);
  return problem ? unsupportedKey(reference, problem) : undefined;
}

/** Expand key syntax before owner resolution without minting an identity or reading storage. */
export function refKeyHome(reference: RecordReference, registry: RefBackendContext["registry"]): StoredRecordHome {
  return expandStoredPath(pathPrototype(reference), { registry });
}

function pathPrototype(reference: RecordReference): RecordReference {
  const owner = reference.owner;
  return owner.type !== "person" && owner.uid === undefined
    ? RecordReferenceSchema.parse({ ...reference, owner: { ...owner, uid: "00000000-0000-4000-8000-000000000000" } }) : reference;
}

function unsupportedKey(reference: RecordReference, condition: string): StoreRefusal {
  return { code: "unsupported", class: "terminal", case: "unhomed-kind", condition: `${reference.kind}: ${condition}`,
    remedy: { text: "Choose a key outside the named record or reserved path, then retry." } };
}

/** Explain a decoded key that cannot be written back at the captured tree path. */
export function storedKeyProblem(context: KeyContext, reference: RecordReference, path: string, ownerResolved = true): string | null {
  const malformed = malformedKeyProblem(reference, context.registry);
  if (malformed) return malformed.condition;
  const key = reference.key;
  const home = expandStoredPath(reference, { registry: context.registry });
  if (home.path !== path) return "The decoded key does not encode this stored path";
  if (reference.kind === "work-item/companion" && typeof key === "string") {
    const problem = companionProblem(context, key, path, home);
    if (problem) return problem;
  }
  if (reference.kind === "personal/document" && typeof key === "string") {
    const problem = personalProblem(reference.owner.name, key, home);
    if (problem) return problem;
  }
  if (!ownerResolved && reference.kind === "work-item/companion") return null;
  return reference.kind === "work-item/companion" || reference.kind === "personal/document" ? aliasProblem(context, reference, path) : null;
}

function aliasProblem(context: KeyContext, reference: RecordReference, path: string): string | null {
  const decoded = decodeStoredReference(context.registry, reference.owner, context.registry[reference.kind].family, path,
    { formatVersion: 1, formats: {}, slug: reference.owner.name });
  if (!decoded) return "The stored path does not decode as a record";
  if (!("owner" in decoded)) return decoded.condition;
  return sameReference(reference, decoded) ? null : `The path decodes as ${decoded.kind} with key ${JSON.stringify(decoded.key)}`;
}

function companionProblem(context: KeyContext, key: string, path: string, home: StoredRecordHome): string | null {
  if (isOwnerMetadataName(path.split("/")[0] ?? "")) return `The companion path belongs to reserved owner metadata storage at ${path}`;
  const reservedNames = Object.values(context.registry).flatMap((candidate) => {
    const prefix = candidate.id !== "work-item/companion" ? /^([a-z0-9-]+)-<slug>\.md$/u.exec(candidate.ref?.path ?? "")?.[1] : null;
    return prefix ? [{ prefix, kind: candidate.id }] : [];
  });
  const fixed = !isSlugSafe(key) ? fixedStoredPathKind(context.registry, "work-item", path) : undefined;
  if (fixed) return `The companion path belongs to ${fixed}`;
  const reserved = isSlugSafe(key) && reservedNames.find((candidate) => candidate.prefix === key);
  if (reserved) return `The companion key names ${reserved.kind}`;
  return reservedPath(path, ["review", "conflicts", "receipts", home.manifestPath.slice(0, -1)], home.metadataPath)
    ? `The companion path belongs to reserved storage at ${path}` : null;
}

function personalProblem(person: string, key: string, home: StoredRecordHome): string | null {
  const prefix = `${person}/`;
  return reservedPath(key, ["conflicts", "receipts", home.manifestPath.slice(prefix.length, -1)], home.metadataPath.slice(prefix.length))
    ? `The personal key belongs to reserved storage at ${key}` : null;
}

type MalformedKeyProblem = { kind: "malformed" | "reserved-internal-path"; condition: string };

function malformedKeyProblem(reference: RecordReference, registry: RefBackendContext["registry"]): MalformedKeyProblem | null {
  const key = reference.key;
  if (reference.kind === "personal/document" && typeof key === "string") {
    if (key.split("/").includes(".internal")) {
      return { kind: "reserved-internal-path", condition: "The personal key contains a reserved .internal path segment." };
    }
    if (key === IDENTITY_STATUS_FILENAME) return { kind: "malformed", condition: "The personal key names derived state" };
  }
  const value = typeof key === "object" ? key.activity : key;
  const shape = registry[reference.kind].key;
  if (value && !isWellFormedUnicode(value)) {
    return { kind: "malformed", condition: "The key holds a lone surrogate, which is not well-formed Unicode" };
  }
  if (value && (hasControl(value) || (shape === "id" || shape === "pass") && value.includes("/"))) {
    return { kind: "malformed", condition: "The key holds a control character or more than one path segment for an ID or activity" };
  }
  return null;
}

function reservedPath(path: string, roots: readonly string[], metadata: string): boolean {
  return path === metadata || path.startsWith(`${metadata}/`)
    || roots.some((root) => path === root || path.startsWith(`${root}/`));
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const point = value.charCodeAt(index);
    if (point < 32 || point >= 127 && point <= 159) return true;
  }
  return false;
}
