/** what each change to an Errand's grant is made of: the entries it logs, and the ID of the clone that makes it */
import { lstat, readFile, realpath } from "node:fs/promises";
import { readGitDirectories } from "../git/directories.js";
import type { Store } from "../store/contract.js";
import { readClashingGrants, type StoredAutonomyGrant } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import { getOrCreateMachineId } from "../store/machine-id.js";
import type { AutonomyLogFacts } from "./log-reading.js";

/** when a change was made, and the random source for the IDs it draws */
export interface ChangeDraw { readonly at: Date; readonly random: () => number }

/** the command a log entry names as its cause, and why the change was made */
export interface ChangeCause { readonly verb: string; readonly reason: string }

/** add one entry whose words are ARC's own, and so always fit */
export function logEntry(log: string | null, entry: AutonomyEntry, draw: ChangeDraw): { readonly id: string; readonly log: string } {
  const added = addAutonomyEntry(log, entry, draw);
  if (added.status === "refused") throw new Error(added.condition);
  return added;
}

/** log the end of each grant given, in that order. an end in the log holds whichever version of the grant a sync keeps */
export function logEnds(log: string | null, grants: readonly string[], cause: ChangeCause, draw: ChangeDraw): string | null {
  return grants.reduce<string | null>((held, grant) => logEntry(held, { type: "change", kind: "ended", grant, ...cause }, draw).log, log);
}

/** the ID of each grant that a sync kept beside the stored one and that the log has not ended */
export async function readGrantsBeside(store: Pick<Store, "read">, stored: StoredAutonomyGrant & { readonly status: "whole" }, { endedGrants }: Pick<AutonomyLogFacts, "endedGrants">): Promise<string[]> {
  const beside = new Set((await readClashingGrants(store, stored)).map(({ id }) => id));
  return [...beside].filter(id => id !== stored.grant.id && !endedGrants.includes(id));
}

/** the ID this clone keeps for an identity, made where it keeps none yet */
export async function ownCloneId(checkoutRoot: string, identity: string): Promise<string> {
  const fs = { lstat, realpath, readFile: (path: string) => readFile(path, "utf8") }, { commonDir } = await readGitDirectories(checkoutRoot, fs);
  return getOrCreateMachineId({ commonGitDir: commonDir, identity, fs });
}
