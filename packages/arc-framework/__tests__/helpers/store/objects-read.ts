/** Counts what a store reads from git, for a cost that must not grow with a record's history. */
import type { RefStorePorts } from "../../../src/lib/store/ports.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import type { Store } from "../../../src/lib/store/contract.js";

/** count the objects a step reads through git's batch reader, through a store of its own so nothing is held from before */
export async function objectsRead(ports: RefStorePorts, step: (store: Store) => Promise<unknown>): Promise<number> {
  let objects = 0;
  await step(createRefStore({ ...ports, rawExec: (args, options) => {
    if (args.includes("--batch")) objects += Buffer.from(options?.input ?? "").toString("utf8").split("\n").filter(Boolean).length;
    return ports.rawExec(args, options);
  } }));
  return objects;
}
