/** Atomic compare-and-swap updates of Git refs with state-based race reporting. */

import type { GitExec, GitExecInput, GitExecOptions } from "./exec.js";
import { GitProcessError, isCompletedGitFailure, isGitProcessError } from "./process-error.js";
import { retryTornRefListing } from "./ref-listing.js";
import type { GitRefUpdateSession } from "./ref-update-session.js";
import { checkGitVersionFloor } from "./version-floor.js";

/** One ref change whose old value must match, with null requiring absence. */
export type RefChange =
  | { ref: string; next: string; expected: string | null }
  | { ref: string; delete: true; expected: string };

/** A committed transaction, every ref whose observed value defeated it, or the refs that had to be absent and weren't. */
export type RefTransactionOutcome =
  | { status: "committed" }
  | { status: "held"; refs: { ref: string; actual: string }[] }
  | { status: "lost-race"; refs: { ref: string; expected: string | null; actual: string | null }[] };

/** Git process boundaries used by a ref transaction and its failure observations. */
export interface RefTransactionPorts {
  exec: GitExec;
  execInput: GitExecInput;
}

/** Invocation controls shared by the transaction, observations, and version probe. */
export interface RefTransactionOptions extends Pick<GitExecOptions, "cwd" | "signal"> {
  lockWaitMs?: number;
  refUpdateSession?: GitRefUpdateSession;
  /** Refs that must not exist; Git checks them in the same transaction as the changes. */
  absent?: readonly string[];
  /** Log each move under this message, starting a ref's log where it has none. */
  log?: string;
}

/** Give ref writes and tracking fetches the same bounded lock wait in either ref format. */
export function gitRefLockArgs(waitMs = 5_000): string[] {
  return ["-c", `reftable.lockTimeout=${waitMs}`, "-c", `core.filesRefLockTimeout=${waitMs}`];
}

/** Apply every ref change in one expected-value transaction. */
export async function updateRefTransaction(
  ports: RefTransactionPorts,
  changes: readonly RefChange[],
  options: RefTransactionOptions = {},
): Promise<RefTransactionOutcome> {
  const commands = changes.map((change) => {
    if ("delete" in change) return `delete ${change.ref} ${change.expected}`;
    return change.expected === null
      ? `create ${change.ref} ${change.next}`
      : `update ${change.ref} ${change.next} ${change.expected}`;
  });
  const absent = options.absent ?? [];
  // without an old value, verify requires the ref to be absent
  const guards = absent.map((ref) => `verify ${ref}`);
  const execution = { cwd: options.cwd, signal: options.signal };
  try {
    await ports.execInput([
      ...gitRefLockArgs(options.lockWaitMs), "update-ref",
      ...options.log === undefined ? [] : ["--create-reflog", "-m", options.log], "--no-deref", "--stdin",
    ], ["start", ...commands, ...guards, "prepare", "commit", ""].join("\n"), {
      ...execution, uninterruptible: true,
      ...(options.refUpdateSession && { refUpdateSession: options.refUpdateSession }),
    });
    return { status: "committed" };
  } catch (error) {
    if (!isCompletedGitFailure(error)) throw error;
    const stdout = await readTransactionTips(ports, [...changes.map(({ ref }) => ref), ...absent], execution, error);
    const tips = new Map<string, string>();
    for (const line of stdout.split("\n")) {
      const [ref, oid] = line.split(" ");
      if (ref && oid) tips.set(ref, oid);
    }
    const held = absent.flatMap((ref) => { const actual = tips.get(ref); return actual === undefined ? [] : [{ ref, actual }]; });
    if (held.length > 0) return { status: "held", refs: held };
    const raced = changes.flatMap((change) => {
      const actual = tips.get(change.ref) ?? null;
      return actual === change.expected ? [] : [{ ref: change.ref, expected: change.expected, actual }];
    });
    if (raced.length > 0) return { status: "lost-race", refs: raced };
    await checkGitVersionFloor(async () => (await ports.exec("git", ["--version"], execution)).stdout, error);
    throw error;
  }
}

/** Read the transaction's refs back with their names on stdin, so a whole-store transaction never outgrows argv. */
async function readTransactionTips(
  ports: RefTransactionPorts,
  refs: readonly string[],
  execution: Pick<GitExecOptions, "cwd" | "signal">,
  refusal: unknown,
): Promise<string> {
  const [read] = await Promise.allSettled([retryTornRefListing(() => ports.execInput([
    "for-each-ref", "--format=%(refname) %(objectname)", "--stdin",
  ], refs.map((ref) => `${ref}\n`).join(""), execution))]);
  if (read.status === "fulfilled") return read.value;
  // Restart and deadline handling classify the read-back's own Git failure, so it stays the thrown value.
  if (isGitProcessError(read.reason)) throw withRefusalCause(read.reason, refusal);
  const reason = read.reason instanceof Error ? read.reason.message : String(read.reason);
  throw new Error(`Git refused a ref transaction, and reading its refs back failed: ${reason}`, { cause: refusal });
}

function withRefusalCause(failure: GitProcessError, refusal: unknown): GitProcessError {
  return new GitProcessError({ kind: failure.kind, command: failure.command, args: failure.args, exitCode: failure.exitCode,
    signal: failure.signal, isCanceled: failure.isCanceled, timedOut: failure.timedOut, isMaxBuffer: failure.isMaxBuffer,
    stdout: failure.stdout, stderr: failure.stderr, expectedOutcome: failure.expectedOutcome,
    descendantsUnconfirmed: failure.descendantsUnconfirmed, cause: refusal });
}
