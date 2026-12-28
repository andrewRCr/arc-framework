/** Git-compatible manifest trees naming the current tips of registered state refs. */

import { restartOnVanishedStore } from "./repository.js";
import { checkReadSessionLocation } from "./session-movement.js";
import { hashObjectTree, writeObjectTrees } from "./object-trees.js";
import { join } from "node:path";
import { updateStoreRefTransaction } from "./ref-transaction.js";
import { readStoreGitDirectories } from "../checkout-location.js";
import { StateVersionSchema, type StateVersion } from "../identity.js";
import { readRefTips } from "./batch-read.js";
import type { RefBackendContext } from "./context.js";
import { isManifestRef } from "./state-refs.js";
export { isManifestDirectory, isManifestRef, isStateRef } from "./state-refs.js";

/** The local ref that keeps the newest saved state's manifest. */
export const STATE_TOKEN_REF = "refs/arc/tmp/version";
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

/** Compute Git's exact object IDs for a ref manifest, retaining its writable tree entries. */
export function buildRefManifest(tips: ReadonlyMap<string, string>, format: ObjectFormat): RefManifest {
  const node = (): ManifestNode => ({ tips: new Map(), children: new Map() });
  const root = node();
  for (const [ref, oid] of tips) {
    if (!isManifestRef(ref)) continue;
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

async function persistCapturedManifest(context: RefBackendContext, tips: ReadonlyMap<string, string>): Promise<StateVersion> {
  const manifest = buildRefManifest(tips, await readObjectFormat(context));
  const tokenRef = context.readSource?.versionRef ?? STATE_TOKEN_REF;
  if (tips.get(tokenRef) === manifest.version) return manifest.version;
  await writeObjectTrees(context, manifest.trees);
  // A competing checkout may retain a newer token; this captured manifest remains a valid result.
  await updateStoreRefTransaction(context, [{ ref: tokenRef, next: manifest.version, expected: tips.get(tokenRef) ?? null }], {
    cwd: context.checkoutRoot, oneShot: true,
  });
  return manifest.version;
}

/**
 * Compute and retain the current manifest from one local ref-tip snapshot.
 * @param watch - Receives that snapshot, with the saves held aside, for the command's rollback check.
 */
export async function refStateVersion(context: RefBackendContext,
  watch?: { listed?: { version: StateVersion; tips: ReadonlyMap<string, string> } }): Promise<StateVersion> {
  return restartOnVanishedStore(context, async (bound) => {
    const tips = await readRefTips(bound, watch ? { setAside: true } : {});
    const version = await saveCapturedManifest(bound, tips);
    if (watch) watch.listed = { version, tips };
    return version;
  });
}
