/** what tests of the triage read need around it: a store that counts every read it makes, and a checkout with a marker */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { writeWorktreeMarker, type WorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { InboxTriageResultSchema, readInboxTriage } from "../../src/lib/inbox/triage.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import type { Store } from "../../src/lib/store/contract.js";
import { assertSchemaAccepts } from "./schema-assertion.js";
import { ReferenceBackend } from "./store/reference-backend.js";
import { makeTempRoot } from "./temp-repo.js";

const READS = ["read", "list", "lookup", "history", "openWork", "pastRemovals", "pastVersion"] as const;
/** one read the store was asked for: the operation, and the record, kind or family it names */
export type CountedRead = `${typeof READS[number]} ${string}`;

/** a store that notes each read, those of open work and past removals included */
export function countReads(store: Store): { store: Store; reads: CountedRead[] } {
  const reads: CountedRead[] = [];
  const counted = new Proxy(store, { get(target, key) {
    const value: unknown = Reflect.get(target, key, target);
    if (typeof value !== "function") return value;
    const operation = READS.find(name => name === key);
    if (operation === undefined) return value.bind(target);
    return (input?: { reference?: { kind: string; owner: { name: string } }; kind?: string; family?: string }) => {
      reads.push(`${operation} ${input?.reference === undefined ? input?.kind ?? input?.family ?? "" : `${input.reference.kind} of ${input.reference.owner.name}`}`);
      return value.call(target, input) as unknown;
    };
  } });
  return { store: counted, reads };
}

/** the triage read of a context, checked against its published schema */
export async function triage(context: InboxContext, reviewAfterDays = 90) {
  const result = assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(JSON.stringify(await readInboxTriage({ reviewAfterDays }, context))));
  if (result.state !== "read") throw new Error(`${result.code}: ${result.reason}`);
  return result;
}

/** the context of a command that runs in a primary checkout, whose files show the marker without starting Git */
export async function inPrimaryCheckout(context: InboxContext, marker?: WorktreeMarker): Promise<InboxContext> {
  const root = await makeTempRoot("arc-triage-");
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git"));
  if (marker !== undefined) await writeWorktreeMarker(root, marker);
  return { ...context, checkout: { root, exec: async () => { throw new Error("Git was started"); } } };
}

/** set the clock of an in-memory store's own writes */
export function setStoreClock(store: Store, at: Date): void {
  if (!(store instanceof ReferenceBackend)) throw new Error("Only the in-memory store's clock can be set");
  store.environment.now = () => at.getTime();
}
