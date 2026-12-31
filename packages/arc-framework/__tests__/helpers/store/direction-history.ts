/** two real clones of one project and their state remote, in which different people change the direction document */
import { onTestFinished, vi } from "vitest";
import { createRefStore } from "../../../src/lib/store/create.js";
import type { HistoryEntry, Store } from "../../../src/lib/store/contract.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { RemovalRecord } from "../../../src/lib/store/removal-record.js";
import { directionReference as reference } from "../direction-document.js";
import { refSyncFixture } from "./ref-sync.js";
import { success, testProvenance } from "./suite-tools.js";

/** the ref that holds the document */
export const DIRECTION_REF = "refs/arc/project/direction";

/** open the two clones. everything saved from here on is dated a minute apart, so that no two changes share a date. */
export async function directionClones() {
  const h = await refSyncFixture();
  let minutes = 0;
  const tick = (): void => { vi.stubEnv("GIT_COMMITTER_DATE", new Date(Date.UTC(2026, 11, 1, 12, minutes += 1)).toISOString()); };
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const clone = ({ ports, git, root }: typeof h.a, actor: string) => {
    const store = createRefStore({ ...ports, actor: async () => actor });
    const read = async (): Promise<StoreRecord> => success(await store.read({ reference }));
    return { store, git, root, ports, read,
      /** save the whole document over the version it was read at, the one stored now unless another is given */
      save: async (content: string, over?: StoreRecord | null, removals?: RemovalRecord[]): Promise<StoreRecord> => {
        tick();
        const held = await store.read({ reference }), before = over === undefined ? held.status === "ok" ? held.result : null : over;
        success(await store.batch({ writes: [{ action: "put", reference, expected: before?.version ?? null, content }],
          provenance: { ...testProvenance, ...removals && { removals } } }));
        return read();
      },
      /** take in what the other clone published, and publish what this one then holds */
      sync: async (): Promise<StoreRecord> => {
        tick();
        success(await store.pull());
        success(await store.push());
        return read();
      },
      /** the commit that holds the document now, and any commit by its name in Git */
      tip: async (name = DIRECTION_REF): Promise<string> => (await git(["rev-parse", name])).stdout.trim(),
      history: async (): Promise<HistoryEntry[]> => success(await store.history({ reference, attribution: true, ancestry: true })) };
  };
  return { ann: clone(h.a, "ann"), bo: clone(h.b, "bo"), tick };
}
/** one of the two clones */
export type DirectionClone = Awaited<ReturnType<typeof directionClones>>["ann"];

/** what a step costs in Git: each command it starts, in order, and how many objects it reads */
export async function gitWork({ ports }: Pick<DirectionClone, "ports">, step: (store: Store) => Promise<unknown>): Promise<{ commands: string[]; objects: number }> {
  const commands: string[] = [];
  let objects = 0;
  // a setting given with -c stands before the command's name
  const started = (args: readonly string[]): void => { commands.push(args.find((arg, at) => !arg.startsWith("-") && args[at - 1] !== "-c") ?? ""); };
  await step(createRefStore({ ...ports,
    exec: (program, args, options) => { started(args); return ports.exec(program, args, options); },
    execInput: (args, input, options) => { started(args); return ports.execInput(args, input, options); },
    rawExec: (args, options) => {
      started(args);
      if (args.includes("--batch")) objects += Buffer.from(options?.input ?? "").toString("utf8").split("\n").filter(Boolean).length;
      return ports.rawExec(args, options);
    } }));
  return { commands, objects };
}
