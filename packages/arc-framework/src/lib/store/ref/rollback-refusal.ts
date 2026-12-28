/** Say which records lost saves outside ARC, and give the commands that settle each one. */

import { quoteShellArgument } from "../../release/commit-message-retry.js";
import type { StoreRefusal } from "../refusal.js";
import { StoreRefusalError } from "../refusal-error.js";
import type { PullNotice } from "../sync.js";
import type { RefBackendContext } from "./context.js";
import { isUnavailableGraphFailure } from "./history-graph.js";
import { keptSavesRef, rolledBackRef } from "./rollback-refs.js";
import { readSyncRefs } from "./sync-graph.js";

interface Rollback {
  ref: string; name: string;
  /** The newest saves the record lost, and the version it holds now, if it still exists. */
  lost: string; current: string | null;
  /** How many saves only the lost version holds, and how many only the current one does; null where Git can't read the history. */
  missing: number | null; added: number | null;
}

/**
 * Describe every rolled-back record at once, since restoring one leaves the others stopped.
 * @param pins - each record's lost-saves ref and the commit it holds
 */
export async function rollbackRefusal(context: RefBackendContext, pins: ReadonlyMap<string, string>):
Promise<Extract<StoreRefusal, { code: "record-rolled-back" }>> {
  const refs = [...pins].map(([pin, lost]) => ({ ref: rolledBackRef(pin), lost })).sort((left, right) => left.ref < right.ref ? -1 : 1);
  const current = await readSyncRefs(context, refs.map(({ ref }) => ref));
  const rollbacks = await Promise.all(refs.map(({ ref, lost }) => measureRollback(context, ref, lost, current.get(ref) ?? null)));
  const git = ["git", ...context.repository?.gitDir ? [`--git-dir=${context.repository.gitDir}`] : []];
  const command = (...args: string[]): string => [...git, "update-ref", ...args].map(shellWord).join(" ");
  const setAside = (ref: string, commit: string): string => command(keptSavesRef(ref, commit), commit);
  const restore = rollbacks.flatMap(({ ref, lost, current: held, added }) => [
    ...held !== null && added !== 0 ? [setAside(ref, held)] : [], command(ref, lost, held ?? "0".repeat(lost.length))]);
  return { code: "record-rolled-back", class: "recoverable", refs: rollbacks.map(({ ref }) => ref),
    condition: rollbacks.map(describeRollback).join("\n"),
    remedy: { text: [`Restore the lost saves:`, ...restore, "Or keep what is there now, and set the lost saves aside:",
      ...rollbacks.map(({ ref, lost }) => setAside(ref, lost)),
      "Until you choose, commands that write these records stop, and arc save can stop too. Either choice keeps both versions."].join("\n") } };
}

/** The refusal a write stopped on because a record it moves has unsettled lost saves, if that is what stopped it. */
export function stoppedByRollback(error: unknown): Extract<StoreRefusal, { code: "record-rolled-back" }> | null {
  return error instanceof StoreRefusalError && error.refusal.code === "record-rolled-back" ? error.refusal : null;
}

/** Report a pull's step that such a record held back, so the pull goes on with the others. */
export function heldByRollback(error: unknown): PullNotice[] | null {
  const refusal = stoppedByRollback(error);
  return refusal?.refs.map((ref) => ({ kind: "namespace-corrupt", ref, condition: refusal.condition, remedy: refusal.remedy })) ?? null;
}

async function measureRollback(context: RefBackendContext, ref: string, lost: string, current: string | null): Promise<Rollback> {
  const read = async (args: string[]): Promise<string> =>
    (await context.exec("git", args, { cwd: context.checkoutRoot, objectAccess: "local-only", diagnosticLocale: "stable" })).stdout.trim();
  const count = async (args: string[]): Promise<(number | null)[]> => {
    try { return (await read(["rev-list", "--count", ...args])).split(/\s+/u).map(Number); }
    catch (error) {
      if (!await isUnavailableGraphFailure(context, error)) throw error;
      return [null, null];
    }
  };
  const [subject, [missing = 0, added = 0]] = await Promise.all([read(["rev-list", "--no-walk", "--no-commit-header", "--format=%s", lost]),
    count(current === null ? [lost, "--not", "--glob=refs/arc/*"] : ["--left-right", `${lost}...${current}`])]);
  return { ref, name: subject.slice(subject.lastIndexOf(" ") + 1), lost, current, missing, added };
}

function describeRollback({ ref, name, lost, current, missing, added }: Rollback): string {
  const record = name === "" || ref.endsWith(`/${name}`) || name === ref ? ref : `${ref} (${name})`;
  const newer = lost.slice(0, 12), older = current?.slice(0, 12);
  if (missing === null || added === null) return `${record} ${older === undefined ? `was deleted outside ARC at ${newer}` : `changed outside ARC from ${newer} to ${older}`}. Git can't read all of its history, so the saves that would be lost can't be counted.`;
  if (older === undefined) return `${record} was deleted outside ARC at ${newer}, and ${saves(missing)} would be lost with it.`;
  if (added === 0) return `${record} went back outside ARC from ${newer} to ${older}, which lacks ${saves(missing)}.`;
  return `${record} was replaced outside ARC: ${newer} holds ${saves(missing)} that ${older} lacks, and ${older} holds ${saves(added)} that ${newer} lacks.`;
}

/** Leave a word no shell would expand unquoted, so the command pastes into any of them. */
function shellWord(value: string): string { return /^[\w./:=-]+$/u.test(value) ? value : quoteShellArgument(value); }

function saves(count: number): string { return `${String(count)} ${count === 1 ? "save" : "saves"}`; }
