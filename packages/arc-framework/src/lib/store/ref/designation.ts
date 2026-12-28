/** Clone-wide remote roles read in the primary repository's configuration context. */
import { rememberRefLookup } from "./operation-scope.js";
import { join } from "node:path";
import { readStoreGitDirectories } from "../checkout-location.js";
import type { RefBackendContext } from "./context.js";
import type { Remedy } from "../refusal.js";
import type { SyncState } from "../sync.js";
import { layoutRecoveryRemedy } from "./layout-recovery.js";

/** One configured remote and its explicit state role, if any. */
export interface RefRemoteDesignation { name: string; role?: "push" | "read" | "off"; url: string; repository: "code" | "backing" }
/** Counted candidates preserve the code-remote/backing distinction for sync and settings. */
export interface RefDesignation {
  storeDirectoryPresent: boolean;
  codeRemote: string | null;
  codeRemotes: RefRemoteDesignation[];
  remotes: RefRemoteDesignation[];
  backing: RefRemoteDesignation | null;
  pushes: RefRemoteDesignation[];
}

/** Read common-directory config, including the primary worktree and global layers. */
export async function readRefDesignation(context: RefBackendContext, common?: string): Promise<RefDesignation> {
  const commonDir = common ?? (await readStoreGitDirectories(context)).commonDir;
  const config = await repositoryConfig(context, commonDir);
  const code = configRemotes(config, "code");
  const codeRemote = code.length === 0 ? null : config.get("remote.pushdefault") ?? (code.length === 1 ? code[0]?.name ?? null : code.some(({ name }) => name === "origin") ? "origin" : null);
  const store = join(commonDir, "arc", "store");
  const storeDirectoryPresent = await directoryExists(context, store);
  const backing = storeDirectoryPresent
    ? configRemotes(await repositoryConfig(context, store), "backing").find(({ name }) => name === "backing") ?? null : null;
  const remotes = code.filter(({ name, role }) => name !== "backing" && (backing === null || name === codeRemote || role === "read"));
  if (backing) remotes.push(backing);
  return { storeDirectoryPresent, codeRemote, codeRemotes: code, backing, remotes, pushes: remotes.filter(({ role }) => role === "push") };
}

/** select the single configured publisher */
export function statePublisher(designation: RefDesignation): RefRemoteDesignation | undefined {
  return designation.pushes.length === 1 ? designation.pushes[0] : undefined;
}

/** Configuration-only stops precede any fetch or publication. */
export function refDesignationStop(designation: RefDesignation): SyncState | null {
  if (designation.storeDirectoryPresent && designation.pushes.some(({ name, repository }) => repository === "code" && name === designation.codeRemote)) return {
    status: "move-incomplete", ...designation.pushes.length > 1 ? ambiguousDesignation(designation) : {
      condition: "The code remote carries push beside the separate store directory.", remedy: layoutRecoveryRemedy() },
  };
  if (designation.pushes.length > 1) return { status: "designation-ambiguous", remotes: designation.pushes.map(({ name }) => name),
    remedy: ambiguousDesignation(designation).remedy };
  return designation.remotes.every(({ role }) => role === "off") ? { status: "no-remote" } : null;
}

/** Name the competing publication grants and the setting that resolves their layout ambiguity. */
export function ambiguousDesignation(designation: RefDesignation): { condition: string; remedy: Remedy } {
  return { condition: `Remotes ${designation.pushes.map(({ name }) => name).join(", ")} each carry push, so no one layout is designated.`,
    remedy: { text: "Keep push on the current state publisher and set the other push roles to off with arc store remote <name> off. To move state, then run arc store migrate --to <remote>." } };
}

/** Presence alone selects an installed store; filesystem failures remain visible. */
export async function directoryExists(context: Pick<RefBackendContext, "fs">, path: string): Promise<boolean> {
  try { await context.fs.lstat(path); return true; }
  catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

async function repositoryConfig(context: RefBackendContext, gitDir: string): Promise<Map<string, string>> {
  return rememberRefLookup(context, repositoryConfig, [gitDir], async () => {
    const { stdout } = await context.rawExec([`--git-dir=${gitDir}`, "config", "--null", "--list", "--includes"], { cwd: context.checkoutRoot });
    const values = new Map<string, string>();
    for (const row of new TextDecoder().decode(stdout).split("\0").filter(Boolean)) {
      const boundary = row.indexOf("\n");
      values.set(boundary < 0 ? row : row.slice(0, boundary), boundary < 0 ? "true" : row.slice(boundary + 1));
    }
    return values;
  }, gitDir);
}

function configRemotes(config: ReadonlyMap<string, string>, repository: RefRemoteDesignation["repository"]): RefRemoteDesignation[] {
  return [...config].flatMap<RefRemoteDesignation>(([key, url]) => {
    const match = /^remote\.(.+)\.url$/u.exec(key), name = match?.[1];
    if (!name) return [];
    const role = config.get(`remote.${name}.arc-state`);
    return [{ name, url, repository, ...(role === "push" || role === "read" || role === "off" ? { role } : {}) }];
  }).sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
}
