/** Counts what a store reads from git, for a cost that must not grow with a record's history. */
import type { RefStorePorts } from "../../../src/lib/store/ports.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import type { Store } from "../../../src/lib/store/contract.js";

/** what a step read through git's batch reader; the bytes show a growing object that the number of objects hides */
export interface GitReads { objects: number; bytes: number }

/** measure what a step reads through git's batch reader, through a store of its own so nothing is held from before */
export async function gitReads(ports: RefStorePorts, step: (store: Store) => Promise<unknown>): Promise<GitReads> {
  const reads: GitReads = { objects: 0, bytes: 0 };
  await step(createRefStore({ ...ports, rawExec: async (args, options) => {
    const result = await ports.rawExec(args, options);
    if (args.includes("--batch")) {
      reads.objects += Buffer.from(options?.input ?? "").toString("utf8").split("\n").filter(Boolean).length;
      reads.bytes += result.stdout.length;
    }
    return result;
  } }));
  return reads;
}

/** count the objects alone, for a step whose objects do not grow */
export async function objectsRead(ports: RefStorePorts, step: (store: Store) => Promise<unknown>): Promise<number> {
  return (await gitReads(ports, step)).objects;
}
