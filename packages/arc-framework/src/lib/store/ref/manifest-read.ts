/** Resolve a state manifest's complete tree structure without fetching its gitlink tips. */

import type { RefBackendContext } from "./context.js";
import { readBatchObjects, type BatchObject } from "./batch-read.js";
import { buildRefManifest, isManifestDirectory, isManifestRef, readObjectFormat, type ManifestEntry } from "./manifest.js";

/** Return only complete canonical manifests; unavailable or other objects do not resolve. */
export async function readRefManifest(context: RefBackendContext, version: string): Promise<ReadonlyMap<string, string> | null> {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(version)) return null;
  const session = context.readSession;
  if (!session) return captureRefManifest(context, version);
  const manifests = session.manifests ??= new Map<string, Promise<ReadonlyMap<string, string> | null>>();
  const prior = manifests.get(version);
  if (prior) return prior;
  const pending = captureSessionManifest(context, session, version).then((tips) => {
    if (!tips) manifests.delete(version);
    return tips;
  }, (error: unknown) => {
    manifests.delete(version);
    throw error;
  });
  manifests.set(version, pending);
  return pending;
}

async function captureSessionManifest(context: RefBackendContext, session: NonNullable<RefBackendContext["readSession"]>,
  version: string): Promise<ReadonlyMap<string, string> | null> {
  // The version names the opening tips even when its manifest no longer exists on disk.
  const own = await (session.manifestVersion ??= readObjectFormat(context)
    .then(format => buildRefManifest(session.tips, format).version)
    .catch((error: unknown) => { session.manifestVersion = undefined; throw error; }));
  if (version !== own) return captureRefManifest(context, version);
  // A saved manifest enumerates shallower refs first as it walks its directory levels.
  return new Map([...session.tips].filter(([ref]) => isManifestRef(ref))
    .sort(([left], [right]) => left.split("/").length - right.split("/").length));
}

async function captureRefManifest(context: RefBackendContext, version: string): Promise<ReadonlyMap<string, string> | null> {
  let pending = [{ oid: version, prefix: "refs/arc/" }];
  const tips = new Map<string, string>();
  while (pending.length > 0) {
    const objects = await readBatchObjects(context, [...new Set(pending.map(({ oid }) => oid))]);
    const next: typeof pending = [];
    for (const { oid, prefix } of pending) {
      const entries = manifestEntries(objects.get(oid), version.length / 2);
      if (!entries || !collectEntries(entries, prefix, tips, next)) return null;
    }
    pending = next;
  }
  return buildRefManifest(tips, version.length === 64 ? "sha256" : "sha1").version === version ? tips : null;
}

function collectEntries(entries: readonly ManifestEntry[], prefix: string, tips: Map<string, string>,
  next: { oid: string; prefix: string }[]): boolean {
  for (const entry of entries) {
    const ref = prefix + entry.name;
    if (entry.mode === "40000") {
      if (!isManifestDirectory(ref)) return false;
      next.push({ oid: entry.oid, prefix: `${ref}/` });
      continue;
    }
    if (!isManifestRef(ref)) return false;
    tips.set(ref, entry.oid);
  }
  return true;
}

function manifestEntries(object: BatchObject | null | undefined, width: number): ManifestEntry[] | null {
  if (object?.type !== "tree") return null;
  const entries: ManifestEntry[] = [];
  const names = new Set<string>();
  let cursor = 0;
  const bytes = object.bytes;
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  while (cursor < bytes.length) {
    const space = bytes.indexOf(32, cursor), nul = bytes.indexOf(0, space + 1);
    if (space < cursor || nul <= space + 1 || nul + 1 + width > bytes.length) return null;
    let mode: string, name: string;
    try {
      mode = decoder.decode(bytes.subarray(cursor, space));
      name = decoder.decode(bytes.subarray(space + 1, nul));
    } catch { return null; }
    if (mode !== "40000" && mode !== "160000") return null;
    if (name.includes("/") || names.has(name)) return null;
    names.add(name);
    entries.push({ mode, name, oid: Buffer.from(bytes.subarray(nul + 1, nul + 1 + width)).toString("hex") });
    cursor = nul + 1 + width;
  }
  return entries;
}
