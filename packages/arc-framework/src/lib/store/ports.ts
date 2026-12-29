/** Explicit I/O and lazy policy seams for operational storage backends. */

import type { GitExec, GitExecInput, RawGitExec } from "../git/exec.js";
import type { GitDirectories } from "../git/directories.js";
import type { Slug } from "../kernel/schema/slug.js";
import type { KindId } from "./catalog.js";
import type { KindDefinition } from "./registry.js";
/** File types used by the lifecycle walk; symbolic links are never regular records. */
export interface StoreDirectoryEntry {
  name: string;
  isFile(): boolean;
  isDirectory(): boolean;
}
/** Whole-file storage boundary, including exclusive creation of transition records. */
export interface StoreFileAccess {
  readFile(path: string): Promise<string>;
  readdir(path: string): Promise<StoreDirectoryEntry[]>;
  lstat(path: string): Promise<{ size: number; mtimeMs: number; isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean }>;
  mkdir(path: string, options: { recursive: boolean }): Promise<unknown>;
  writeFile(path: string, content: string): Promise<void>;
  exclusiveCreate(path: string, content: string): Promise<void>;
  unlink(path: string): Promise<void>;
}
/** Operation-scoped lock whose location is resolved only when acquired. */
export type StoreWriteLock = <T>(operation: () => Promise<T>) => Promise<T>;
/** Required dependencies; construction observes none of these ports. */
export interface StorePorts {
  exec: GitExec;
  execInput: GitExecInput;
  fs: StoreFileAccess;
  clock: () => Date;
  checkoutRoot: string;
  identity: () => Promise<Slug | null>;
  remote: () => Promise<string | null>;
  locks: { tracked: StoreWriteLock; notes: StoreWriteLock };
  /** version probe shared only when the caller binds the same Git for all adapters */
  gitFloor?: import("../git/version-floor.js").GitFloorGate;
}

/** Signal-ended retry waits and independently scheduled deadline bounds. */
export interface RefStoreSleep {
  wait(milliseconds: number, signal: AbortSignal): Promise<void>;
  bound(milliseconds: number, signal: AbortSignal): Promise<void>;
}

/** Directory operations used to install a complete bare repository atomically. */
export interface RefRepositoryFileAccess {
  realpath(path: string): Promise<string>;
  rename(source: string, destination: string): Promise<void>;
  removeDirectory(path: string): Promise<void>;
}

/** Ref backend dependencies; identity and actor resolution stay lazy. */
export interface RefStorePorts {
  exec: GitExec;
  execInput: GitExecInput;
  rawExec: RawGitExec;
  fs: StoreFileAccess & RefRepositoryFileAccess & { writeBytes(path: string, content: Uint8Array): Promise<void> };
  clock: () => Date;
  sleep: RefStoreSleep;
  random: () => number;
  checkoutRoot: string;
  /** The checkout's Git directories, found once and kept after the checkout is removed; absent, each lookup reads them
   * through the checkout. */
  gitDirectories?: () => Promise<GitDirectories>;
  identity: () => Promise<Slug | null>;
  actor: (identity: Slug) => Promise<string>;
  /** Read the invoking checkout's tracked pointer only at destination decisions. */
  backingRepository: () => Promise<string | null>;
  /** Explicit remote migrations require a command-owned writer for the tracked pointer. */
  writeBackingRepository?: (value: string | null) => Promise<void>;
  registry?: Readonly<Record<KindId, KindDefinition>>;
  /** Observe an explicit move step before it runs; fault tests may interrupt the operation here. */
  migrateStep?: (step: string) => Promise<void>;
  /** Acquire a state ref lock or the "layout" lock in the code repository's common Git directory. */
  lock: (ref: string, waitMs?: number) => Promise<() => Promise<void>>;
}
