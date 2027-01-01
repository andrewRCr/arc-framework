/** Git-compatible manifest trees naming the current tips of registered state refs. */

import { restartOnVanishedStore } from "./repository.js";
import { checkReadSessionLocation } from "./session-movement.js";
import { hashObjectTree, writeObjectTrees } from "./object-trees.js";
import { join } from "node:path";
import { updateStoreRefTransaction } from "./ref-transaction.js";
import { readStoreGitDirectories } from "../checkout-location.js";
import { FAMILY_IDS, familyOf } from "../catalog.js";
import { StateVersionSchema, type StateVersion } from "../identity.js";
import { isArchiveRef } from "./archive-read.js";
import { HistoryRefSchema } from "../refusal.js";
import { matchesFamilyRef, matchesFamilyRefDirectory, refOwnerNamed } from "./codec.js";
import { isTokenFamily } from "./path-decode.js";
import { DOCUMENT_KINDS, type DocumentTips, type VersionWithDocuments } from "../documents.js";
import { readRefTips } from "./batch-read.js";
import type { RefBackendContext } from "./context.js";

/** Supported object hashing, selected from the store's own common config. */
export type ObjectFormat = "sha1" | "sha256";
/** A tree entry in both Git's binary object and mktree input. */
export interface ManifestEntry { mode: "40000" | "160000"; name: string; oid: string }
/** Children precede parents so all manifest trees can be written in one batch. */
export interface ManifestTree { oid: string; entries: readonly ManifestEntry[] }
/** The root's object ID is the saved-state token. */
export interface RefManifest { version: StateVersion; trees: readonly ManifestTree[] }
interface ManifestNode { tips: Map<string, string>; children: Map<string, ManifestNode> }

/** Read the configured object format without invoking Git or consulting identity. */
export async function readObjectFormat(context: RefBackendContext): Promise<ObjectFormat> {
  const gitDir = context.repository?.gitDir ?? context.repository?.commonDir ?? (await readStoreGitDirectories(context)).commonDir;
  const config = await context.fs.readFile(join(gitDir, "config"));
  let extensions = false;
  let format: ObjectFormat = "sha1";
  for (const line of config.split(/\r?\n/u)) {
    const section = /^\s*\[([^\]]+)\]/u.exec(line);
    if (section) { extensions = section[1]?.trim().toLowerCase() === "extensions"; continue; }
    const assignment = extensions ? /^\s*objectformat\s*=\s*(?:"(sha1|sha256)"|(sha1|sha256))\s*(?:[#;].*)?$/iu.exec(line) : null;
    if (assignment) format = (assignment[1] ?? assignment[2])?.toLowerCase() === "sha256" ? "sha256" : "sha1";
  }
  return format;
}

/** select the refs a state token names: the registered ones it covers and the archive, never history or machine-local and
 * control refs */
export function isManifestRef(ref: string): boolean {
  return FAMILY_IDS.some((family) => isTokenFamily(family) && matchesFamilyRef(ref, family)) || isArchiveRef(ref);
}

/** whether a ref holds state as it stands: one that a token names, or one that every token leaves out. history is none */
export function isLiveStateRef(ref: string): boolean {
  return isManifestRef(ref) || FAMILY_IDS.some(family => matchesFamilyRef(ref, family));
}

/** A directory prefix that can lead to a registered live ref or archive quarter. */
export function isManifestDirectory(ref: string): boolean {
  return ref === "refs/arc/archive" || FAMILY_IDS.some(family => isTokenFamily(family) && matchesFamilyRefDirectory(ref, family));
}

/** A logical state ref: a registered live ref, or an item's retained history ref in exactly the history grammar. */
export function isStateRef(ref: string): boolean {
  return isLiveStateRef(ref) || HistoryRefSchema.safeParse(ref).success;
}

/** Compute Git's exact object IDs for a ref manifest, retaining its writable tree entries. */
export function buildRefManifest(tips: ReadonlyMap<string, string>, format: ObjectFormat): RefManifest {
  return assembleRefManifest(tips, format);
}

function assembleRefManifest(tips: ReadonlyMap<string, string>, format: ObjectFormat, documentRefs?: Map<string, string>): RefManifest {
  const node = (): ManifestNode => ({ tips: new Map(), children: new Map() });
  const root = node();
  for (const [ref, oid] of tips) {
    if (!isManifestRef(ref)) {
      if (documentRefs !== undefined && ref.endsWith("/direction")) documentRefs.set(ref, oid);
      continue;
    }
    const parts = ref.slice("refs/arc/".length).split("/");
    const name = parts.pop() ?? "";
    let parent = root;
    for (const part of parts) {
      let child = parent.children.get(part);
      if (!child) { child = node(); parent.children.set(part, child); }
      parent = child;
    }
    parent.tips.set(name, oid);
  }
  const trees: ManifestTree[] = [];
  const version = StateVersionSchema.parse(hashTree(root, format, trees));
  return { version, trees };
}

function hashTree(node: ManifestNode, format: ObjectFormat, trees: ManifestTree[]): string {
  const entries: ManifestEntry[] = [...node.tips].map(([name, oid]) => ({ name, oid, mode: "160000" }));
  for (const [name, child] of node.children) entries.push({ name, oid: hashTree(child, format, trees), mode: "40000" });
  const tree = hashObjectTree(entries, format);
  trees.push(tree);
  return tree.oid;
}

/** Persist a captured manifest and retain it with an expected-value local token ref. */
export async function saveCapturedManifest(context: RefBackendContext, tips: ReadonlyMap<string, string>): Promise<StateVersion> {
  return (await saveCapturedVersion(context, tips)).version;
}

async function saveCapturedVersion(context: RefBackendContext, tips: ReadonlyMap<string, string>): Promise<VersionWithDocuments> {
  const session = context.readSession;
  if (!session) return persistCapturedManifest(context, tips);
  while (session.retainedVersion) {
    try { return await session.retainedVersion; }
    catch { /* the call that started the attempt gets the failure. waiters can retry. */ }
  }
  session.retainedVersion = checkReadSessionLocation(context).then(() => persistCapturedManifest(context, session.tips)).catch((error: unknown) => {
    session.retainedVersion = undefined;
    throw error;
  });
  return session.retainedVersion;
}

async function persistCapturedManifest(context: RefBackendContext, tips: ReadonlyMap<string, string>): Promise<VersionWithDocuments> {
  const documentRefs = new Map<string, string>();
  const manifest = assembleRefManifest(tips, await readObjectFormat(context), documentRefs);
  const result = { version: manifest.version, documents: documentTips(documentRefs) };
  const tokenRef = context.readSource?.versionRef ?? "refs/arc/tmp/version";
  if (tips.get(tokenRef) === manifest.version) return result;
  await writeObjectTrees(context, manifest.trees);
  // A competing checkout may retain a newer token; this captured manifest remains a valid result.
  await updateStoreRefTransaction(context, [{ ref: tokenRef, next: manifest.version, expected: tips.get(tokenRef) ?? null }], {
    cwd: context.checkoutRoot, oneShot: true,
  });
  return result;
}

/** compute and retain the current manifest, with the tip of each document it leaves out, from one local ref-tip snapshot */
export async function refVersionWithDocuments(context: RefBackendContext): Promise<VersionWithDocuments> {
  return restartOnVanishedStore(context, async bound => saveCapturedVersion(bound, await readRefTips(bound)));
}

function documentTips(refs: ReadonlyMap<string, string>): DocumentTips {
  return DOCUMENT_KINDS.flatMap(kind => {
    const family = familyOf(kind);
    return [...refs].flatMap(([ref, tip]) => matchesFamilyRef(ref, family)
      ? [{ kind, owner: refOwnerNamed(ref, family, undefined).name, tip }] : []);
  });
}

/** Compute and retain the current manifest from one local ref-tip snapshot. */
export async function refStateVersion(context: RefBackendContext): Promise<StateVersion> {
  return restartOnVanishedStore(context, async (bound) => saveCapturedManifest(bound, await readRefTips(bound)));
}
