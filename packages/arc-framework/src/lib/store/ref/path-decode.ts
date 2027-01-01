/** Pure stored-path classification before key admission, shared by reads and validation. */
import { FAMILY_REGISTRY, type KindDefinition } from "../registry.js";
import type { KindId, FamilyId } from "../catalog.js";
import { OwnerIdentitySchema, RecordReferenceSchema, STORED_UID_SOURCE, type OwnerIdentity, type RecordReference } from "../identity.js";
import type { ListingDiagnostic } from "../read.js";
import { isSlugSafe } from "../../kernel/schema/slug.js";
import type { RefMetadata } from "./metadata.js";
import type { BatchObject } from "./batch-read.js";
import { conflictTarget } from "./conflicts-read.js";
import { companionKeyForFile } from "../../layout/index.js";

/** Resolve the top-level family that owns a ref, including shared subtrees. */
export function rootFamily(family: FamilyId): FamilyId {
  const placement = FAMILY_REGISTRY[family].ref;
  return placement && "subtreeOf" in placement ? placement.subtreeOf : family;
}

/** Read an origin's canonical name from the registry's UID-keyed lineage map. */
export function lineageOwner(metadata: RefMetadata, uid: string | undefined): OwnerIdentity {
  return OwnerIdentitySchema.parse({ type: "work-item", uid, name: uid ? metadata.lineage?.[uid] : undefined });
}

/** the diagnostic for a fixed form that names another owner, with every kind whose stored form the path fits */
export type StoredPathMismatch = ListingDiagnostic & { recordKinds: readonly KindId[] };

/** Match an entry's fixed form before considering a work item's generic companion. */
export function decodeStoredReference(registry: Readonly<Record<KindId, KindDefinition>>, owner: OwnerIdentity, family: FamilyId, path: string,
  metadata: RefMetadata, object?: BatchObject | null): RecordReference | StoredPathMismatch | null {
  const kinds = Object.values(registry).filter((kind) => kind.ref && rootFamily(kind.family) === rootFamily(family));
  for (const kind of kinds) {
    if (kind.id === "work-item/companion" || kind.id === "personal/document") continue;
    const candidateOwner = kind.family === "lineage" ? lineageEntryOwner(kind, path, metadata, object) : owner;
    if (!candidateOwner) continue;
    const decoded = decodeStoredKindReference(kind, candidateOwner, path);
    if (decoded) return decoded;
  }
  const companion = rootFamily(family) === "work-item" ? decodeCompanion(owner, path) : null;
  if (companion && typeof companion.key === "string" && isSlugSafe(companion.key)) return companion;
  const mismatch = pathOwnerMismatch(kinds, owner, path);
  if (mismatch) return mismatch;
  if (companion) return companion;
  const document = kinds.find((kind) => kind.id === "personal/document");
  return document ? decodeStoredKindReference(document, owner, path) : null;
}

/** Decode one registered physical path using an already established owner, without reading content or metadata. */
export function decodeStoredKindReference(kind: KindDefinition, owner: OwnerIdentity, path: string): RecordReference | null {
  const key = keyAtPath(kind, owner, path);
  if (key === null) return null;
  const parsed = RecordReferenceSchema.safeParse({ owner, kind: kind.id, ...(kind.key === null ? {} : { key }) });
  return parsed.success ? parsed.data : null;
}

function lineageEntryOwner(kind: KindDefinition, path: string, metadata: RefMetadata,
  object?: BatchObject | null): OwnerIdentity | null {
  const target = kind.id === "lineage/conflict-record" && object ? conflictTarget(object)?.owner : null;
  if (target?.type === "work-item") return target.uid && metadata.lineage?.[target.uid] ? lineageOwner(metadata, target.uid) : target;
  const uid = new RegExp(`^lineage/(${STORED_UID_SOURCE})\\.json$`, "u").exec(path)?.[1];
  return uid && metadata.lineage?.[uid] ? lineageOwner(metadata, uid) : null;
}

function decodeCompanion(owner: OwnerIdentity, path: string): RecordReference | null {
  const parsed = RecordReferenceSchema.safeParse({ owner, kind: "work-item/companion", key: companionKeyForFile(owner.name, path) });
  return parsed.success ? parsed.data : null;
}

function keyAtPath(kind: KindDefinition, owner: OwnerIdentity, path: string): unknown {
  const uid = owner.type === "person" ? "" : owner.uid ?? "";
  const template = kind.ref?.path.replaceAll("<slug>", owner.name).replaceAll("<person>", owner.name).replaceAll("<uid>", uid);
  if (!template) return null;
  const match = new RegExp(`^${escapeRegex(template).replace("<key>", "(.+)")}$`, "u").exec(path);
  if (!match) return null;
  if (kind.key !== "pass") return match[1] ?? "";
  const pass = /^(.*)-(\d+)$/u.exec(match[1] ?? "");
  return pass ? { activity: pass[1], number: Number(pass[2]) } : null;
}

/** Detect a registered fixed form naming a different owner before a generic path can claim it. */
function pathOwnerMismatch(kinds: readonly KindDefinition[], owner: OwnerIdentity, path: string): StoredPathMismatch | null {
  const fitting = kinds.filter((kind) => kind.ref && kind.owner === owner.type && storedKindPattern(kind.ref.path).expression.test(path));
  // a companion's form alone proves nothing, since this owner's ordinary companions can fit it
  const fixed = fitting.find((kind) => kind.id !== "work-item/companion" && namesAnotherOwner(kind, owner, path));
  if (!fixed) return null;
  return { recordKinds: fitting.map((kind) => kind.id), kind: "key-mismatch", key: path,
    condition: `The ${fixed.id} stored path names an owner other than its ref's metadata`,
    remedy: { text: "Repair the path or its owner metadata so they name one owner, then list again." } };
}

/** whether a path has the kind's stored form with another owner's coordinates */
function namesAnotherOwner(kind: KindDefinition, owner: OwnerIdentity, path: string): boolean {
  if (!kind.ref || kind.owner !== owner.type) return false;
  const { expression, coordinates } = storedKindPattern(kind.ref.path);
  const match = expression.exec(path);
  return match !== null && coordinates.some((coordinate, index) => coordinate !== "key" && match[index + 1]
    !== (coordinate === "uid" && owner.type !== "person" ? owner.uid : owner.name));
}

/** Identify a registered fixed form independently of which owner currently holds it. */
export function fixedStoredPathKind(registry: Readonly<Record<KindId, KindDefinition>>, family: FamilyId, path: string): KindId | undefined {
  return Object.values(registry).find((kind) => kind.ref && rootFamily(kind.family) === rootFamily(family)
    && kind.id !== "work-item/companion" && kind.id !== "personal/document" && storedKindPattern(kind.ref.path).expression.test(path))?.id;
}

/** recognize a work item's stored files whose kind a reader takes none of, by name, so that their content can stay unread */
export function unreadItemFiles(registry: Readonly<Record<KindId, KindDefinition>>, reads: (kind: KindId) => boolean): (path: string) => boolean {
  const unread = Object.values(registry).flatMap(kind => kind.ref && kind.family === "work-item" && kind.id !== "work-item/companion" && !reads(kind.id)
    ? [storedKindPattern(kind.ref.path).expression] : []);
  return path => unread.some(expression => expression.test(path));
}

/** a work item's stored files that a read of one record takes nothing from. its conflicts, and the primary its folder may
 * hold under the other primary kind, belong to the read */
export function filesBesideRecord(registry: Readonly<Record<KindId, KindDefinition>>, { kind }: RecordReference): (path: string) => boolean {
  return unreadItemFiles(registry, each => each === kind || each === "work-item/meta" || each === "work-item/record" || isConflictKind(each));
}

/** whether a kind holds the conflicts over other records, which a read of any of those draws from */
export function isConflictKind(kind: KindId): boolean { return kind.endsWith("/conflict-record"); }

function storedKindPattern(template: string): { expression: RegExp; coordinates: string[] } {
  const coordinates: string[] = [];
  const pattern = escapeRegex(template).replace(/<(slug|uid|person|key)>/gu, (_token, coordinate: string) => {
    coordinates.push(coordinate);
    return coordinate === "key" ? "(.+)" : coordinate === "uid" ? `(${STORED_UID_SOURCE})` : "([a-z0-9]+(?:-[a-z0-9]+)*)";
  });
  return { expression: new RegExp(`^${pattern}$`, "u"), coordinates };
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"); }
