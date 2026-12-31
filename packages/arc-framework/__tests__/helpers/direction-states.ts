/** the five ways that ARC can find a direction document once an act is stored, in one table that the tests of each act run */
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { ArchiveQuarterSchema, ArchiveSequenceSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type RecordReference } from "../../src/lib/store/identity.js";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { directionConflict, directionReference, fileConflicts, ownReference } from "./direction-document.js";
import { raceWrites } from "./inbox-race.js";
import { createCountingStore } from "./store/counting-store.js";
import { lifecycleSuccess, type LifecycleReferenceBackend } from "./store/lifecycle-harness.js";
import { recordKey } from "./store/model.js";

/** the person who acts in the tests of an act over a store in memory, and where their own document is stored */
export const ACTOR = "test-user", MINE = ownReference(ACTOR);

/** one way that the document stands */
export interface DocumentState {
  readonly state: "absent" | "readable" | "in conflict" | "unreadable" | "changing throughout";
  /** what the act's result says about the document beside its own report, or null when it says nothing */
  readonly says: RegExp | null;
  /** bring a store that holds no document into the state, and give the store that the act is to run on
   * @param content - the document's text, in which an item has the ID given
   * @param document - which document, the project's when it is left out
   */
  readonly arrange: (store: LifecycleReferenceBackend, content: string, id: string, document?: RecordReference) => Promise<Store>;
}

const provenance = { verb: "save", lifecycleAction: "edit" } as const;

/** store the document, over the version that stands there if there is one */
export async function saveDirection(store: Pick<Store, "read" | "write">, change: (content: string) => string, document: RecordReference = directionReference): Promise<StoreRecord> {
  const held = await store.read({ reference: document }), prior = held.status === "ok" ? held.result : null;
  lifecycleSuccess(await store.write({ action: "put", reference: prior?.reference ?? document, expected: prior?.version ?? null, content: change(prior?.content ?? ""), provenance }));
  return lifecycleSuccess(await store.read({ reference: document }));
}

/** the document's text as it is stored now */
export async function savedDirection(store: Pick<Store, "read">, document: RecordReference = directionReference): Promise<string> { return lifecycleSuccess(await store.read({ reference: document })).content; }

/** every way that the document can stand, each as the store itself brings it about but for the text that no write would take */
export const DOCUMENT_STATES: readonly DocumentState[] = [
  { state: "absent", says: null, arrange: async store => store },
  { state: "readable", says: null, arrange: async (store, content, _id, document) => { await saveDirection(store, () => content, document); return store; } },
  { state: "in conflict", says: /A conflict that nobody has settled is stored in it\. View both versions: arc status --conflicts (?:project|user)-vector\/\S+\./u, arrange: async (store, content, id, document) => {
    const { reference } = await saveDirection(store, () => content, document);
    await fileConflicts(store, directionConflict("one", id, reference));
    return store;
  } },
  { state: "unreadable", says: /takes the names of design units|Work.*backticks/u, arrange: async (store, content, _id, document) => {
    const { reference: stored } = await saveDirection(store, () => content, document);
    const raw = [...store.state.records.values()].find(({ reference }) => sameReference(reference, stored));
    if (raw === undefined) throw new Error("The document was not stored");
    raw.content = content.replace(/^(- _Work:_ ).*$/mu, "$1no backticks");
    return store;
  } },
  { state: "changing throughout", says: /It changed again on each of 3 attempts to write it, and nothing was written\./u, arrange: async (store, content, _id, document) => {
    await saveDirection(store, () => content, document);
    return raceWrites(store, { on: "every", rival: attempt => saveDirection(store, text => `Change ${String(attempt)}.\n\n${text.replace(/^Change \d+\.\n\n/u, "")}`, document) }).store;
  } },
];

/** expect that an act's lines say what a state has to say about the document, in one line with the command that repairs it
 * @param lines - what the act's result says beyond its own report
 * @param document - what the line calls the document
 */
export function expectSaid({ says }: DocumentState, lines: readonly string[], repair: string, document = "The project's direction document"): void {
  if (says === null) { expect(lines).toEqual([]); return; }
  expect(lines).toEqual([expect.stringMatching(new RegExp(`^${document} was not updated\\. [^\\n]+$`, "u"))]);
  expect(lines[0]).toMatch(says);
  expect(lines[0]).toContain(`\`${repair}\``);
}

/** give a store in which one operation fails from the moment that something has been stored, as a repository does that breaks
 * between an act and what follows it
 * @param operation - what fails, by throwing
 * @param isLate - whether a call of that operation comes after the act, given how many batches have landed
 */
export function breakAfterAct(store: Store, operation: "list" | "read" | "batch" | "push", isLate: (landed: number, input: unknown) => boolean = landed => landed > 0): Store {
  let landed = 0;
  return new Proxy(store, { get(target, key) {
    const value: unknown = Reflect.get(target, key, target);
    if (typeof value !== "function") return value;
    return async (input: unknown): Promise<unknown> => {
      if (key === operation && isLate(landed, input)) throw new Error(`git ended with 128 in ${operation}\nfatal: bad object`);
      const result: unknown = await value.call(target, input);
      if (key === "batch" && typeof result === "object" && result !== null && "status" in result && result.status === "ok") landed += 1;
      return result;
    };
  } });
}

/** give a store units that shipped long ago. one is stored as any unit is and the rest are copies of it put beside it, because
 * each write of this store copies everything that it holds. */
async function addShipped(store: LifecycleReferenceBackend, count: number): Promise<void> {
  const meta = (name: string) => renderMetaFile(name, { state: "Shipped", owner: "test-user", workClass: "Light", currentWorkflow: null });
  const unit = (name: string, uid?: string) => recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name, ...uid === undefined ? {} : { uid } }));
  const quarter = ArchiveQuarterSchema.parse("2026-q1"), { reference } = lifecycleSuccess(await store.write({ action: "put", reference: unit("shipped"), expected: null, content: meta("shipped"), placement: { kind: "completed", quarter }, provenance: { verb: "seed-lifecycle", lifecycleAction: "create" } }));
  const first = store.state.records.get(recordKey(reference));
  if (first === undefined) throw new Error("The shipped unit was not stored");
  for (let index = 2; index <= count; index += 1) {
    const copy = unit(`shipped-${String(index)}`, randomUUID());
    store.state.records.set(recordKey(copy), { ...first, reference: copy, content: meta(copy.owner.name), placement: { kind: "completed", quarter, sequence: ArchiveSequenceSchema.parse(String(index).padStart(2, "0")) } });
  }
}

/** what an act read: how often it read anything, and each thing it read from its first look at the document on */
export interface ActReads { readonly all: number; readonly following: readonly string[] }

/** count what an act reads in a project with 10 shipped units, and in one with 1,000
 * @param prepare - make the project and give its store and the act
 */
export async function readsAtBothSizes(prepare: () => Promise<{ store: LifecycleReferenceBackend; act: (store: Store) => Promise<unknown> }>): Promise<{ few: ActReads; many: ActReads }> {
  const count = async (shipped: number): Promise<ActReads> => {
    const { store, act } = await prepare();
    await addShipped(store, shipped);
    const counted = createCountingStore(store);
    await act(counted.store);
    const calls = counted.observations().map(({ operation, input }) => `${operation} ${"reference" in input ? input.reference.kind : "family" in input ? input.kind ?? input.family : input.kind}`);
    return { all: calls.length, following: calls.slice(calls.findIndex(call => call.includes("project-vector"))) };
  };
  return { few: await count(10), many: await count(1_000) };
}
