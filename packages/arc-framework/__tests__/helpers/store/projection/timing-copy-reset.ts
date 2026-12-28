/** return a prepared timing copy to its prepared state between timed commands */

import { timeStoreSetup } from "../profile-timing.js";
import { cp, link, lstat, mkdir, mkdtemp, readFile, readdir, readlink, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";

const DIRECTORY = "directory";

/** which of a copy's files its writers may rewrite in place, so the snapshot holds their bytes rather than a link */
export interface PreparedCopyOptions {
  readonly copied: (path: string) => boolean;
}

/** a prepared copy, a snapshot of its files and each entry's recorded state */
export interface PreparedCopyRecord extends PreparedCopyOptions {
  readonly root: string;
  readonly snapshot: string;
  readonly entries: Map<string, string>;
}

/** what one reset put back and took away, as paths relative to the copy */
export interface PreparedCopyReset {
  readonly restored: readonly string[];
  readonly deleted: readonly string[];
}

// a file's state is its identity as well as its size and time, so a restored link reads as the prepared file
async function entryState(path: string): Promise<string> {
  const stats = await lstat(path, { bigint: true });
  if (stats.isSymbolicLink()) return `link:${await readlink(path)}`;
  return `file:${stats.ino}:${stats.size}:${stats.mtimeNs}`;
}

async function readEntries(root: string): Promise<Map<string, string>> {
  const entries = new Map<string, string>();
  const pending = [""];
  for (let relative = pending.pop(); relative !== undefined; relative = pending.pop()) {
    const children = await readdir(join(root, relative), { withFileTypes: true });
    await Promise.all(children.map(async child => {
      const path = relative === "" ? child.name : `${relative}/${child.name}`;
      if (child.isDirectory()) {
        entries.set(path, DIRECTORY);
        pending.push(path);
        return;
      }
      entries.set(path, await entryState(join(root, path)));
    }));
  }
  return entries;
}

function identity(state: string | undefined): string | undefined {
  return state?.startsWith("file:") === true ? state.split(":")[1] : undefined;
}

async function placeEntry(from: string, to: string, state: string, copied: boolean): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  if (state.startsWith("link:")) await symlink(state.slice("link:".length), to);
  else if (copied) await cp(from, to, { force: true, preserveTimestamps: true });
  else await link(from, to);
}

async function restoreEntry(record: PreparedCopyRecord, path: string, state: string, current: string | undefined): Promise<void> {
  const target = join(record.root, path);
  const source = join(record.snapshot, path);
  const copied = record.copied(path);
  // a linked file written where it stands shares its inode with the snapshot, which no longer holds its bytes
  if (!copied && identity(current) !== undefined && identity(current) === identity(state)) {
    throw new Error(`Prepared copy cannot restore ${path}: it was written in place.`);
  }
  try {
    await rm(target, { recursive: true, force: true });
    await placeEntry(source, target, state, copied);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Prepared copy cannot restore ${path}: ${detail}`, { cause: error });
  }
  const restored = await entryState(target);
  // a copied file comes back as a new inode, so its bytes are compared; a linked one comes back as itself
  const holds = copied ? (await readFile(target)).equals(await readFile(source)) : restored === state;
  if (!holds) throw new Error(`Prepared copy cannot restore ${path}: it does not read as prepared.`);
  if (copied) record.entries.set(path, restored);
}

/**
 * record a prepared copy: copy the files its writers may rewrite in place into a snapshot on the same volume, hard-link
 * the rest there, and note each entry's state
 */
export async function recordPreparedCopy(root: string, options: PreparedCopyOptions): Promise<PreparedCopyRecord> {
  const snapshot = await mkdtemp(join(tmpdir(), "arc-timing-snapshot-"));
  try {
    const entries = await readEntries(root);
    for (const [path, state] of [...entries].sort(([left], [right]) => left < right ? -1 : 1)) {
      if (state === DIRECTORY) await mkdir(join(snapshot, path), { recursive: true });
      else await placeEntry(join(root, path), join(snapshot, path), state, options.copied(path));
    }
    return { root, snapshot, entries, copied: options.copied };
  } catch (error) {
    // the caller never receives the snapshot's path, so a failed recording removes what it placed
    await rm(snapshot, { recursive: true, force: true });
    throw error;
  }
}

/** return the copy to its recorded state, restoring changed and removed files from the snapshot and deleting added entries */
export async function resetPreparedCopy(record: PreparedCopyRecord): Promise<PreparedCopyReset> {
  return timeStoreSetup(async () => {
    const current = await readEntries(record.root);
    const added = new Set([...current.keys()].filter(path => !record.entries.has(path)));
    // an added directory goes with everything in it, so only the outermost added entry is deleted
    const deleted = [...added].filter(path => !added.has(posix.dirname(path))).sort();
    for (const path of deleted) await rm(join(record.root, path), { recursive: true, force: true });

    const restored: string[] = [];
    for (const path of [...record.entries.keys()].sort()) {
      const state = record.entries.get(path);
      const now = current.get(path);
      if (state === undefined || now === state) continue;
      if (state === DIRECTORY) {
        if (now !== undefined) await rm(join(record.root, path), { force: true });
        await mkdir(join(record.root, path), { recursive: true });
        continue;
      }
      await restoreEntry(record, path, state, now);
      restored.push(path);
    }
    return { restored, deleted };
  });
}
