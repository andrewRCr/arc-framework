/** two real clones of a project with design units and an order, for the acts that change the order after them */
import { randomUUID } from "node:crypto";
import type { Store } from "../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { projectIdentityRecord } from "../../../src/lib/store/project-identity.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { WritePlacement } from "../../../src/lib/store/index.js";
import { runArchive } from "../../../src/lib/work-unit/verbs/archive.js";
import { saveDirection } from "../direction-states.js";
import { makeMetaFixture } from "../meta-fixture.js";
import { storeOnlyTransition } from "./fence-repository.js";
import { refSyncFixture } from "./ref-sync.js";
import { success, testProvenance } from "./suite-tools.js";

/** make a design unit, in an open place or a completed one */
export async function makeUnit(store: Store, name: string, placement: WritePlacement = { kind: "active" }): Promise<StoreRecord> {
  const state = placement.kind === "active" ? { state: "Active" } as const : { state: placement.kind === "completed" ? "Shipped" : "Planning", currentWorkflow: null } as const;
  const { reference } = success(await store.write({ action: "put", reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })), expected: null, placement,
    content: makeMetaFixture(name, { ...state, owner: "andrew" }), provenance: testProvenance }));
  return success(await store.read({ reference }));
}

/** read the unit that a name finds */
export async function unitNamed(store: Store, name: string): Promise<StoreRecord> { return success(await store.read({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })) })); }

/** the UID that the store gave a unit */
export function unitId({ reference: { owner } }: StoreRecord): string {
  if (!("uid" in owner) || owner.uid === undefined) throw new Error("Expected a unit with a UID");
  return owner.uid;
}

/** give a project its identity, which a change to its documents observes */
export async function identifyProject(store: Store): Promise<void> {
  const { reference, content } = projectIdentityRecord(randomUUID());
  success(await store.write({ action: "put", reference, expected: null, content, provenance: testProvenance }));
}

/** make two clones, each with the units and the order given
 * @param names - the units, all being built
 */
export async function clonesWithUnits(content: string, names: readonly string[]) {
  const h = await refSyncFixture();
  await identifyProject(h.a.store);
  for (const name of names) await makeUnit(h.a.store, name);
  await saveDirection(h.a.store, () => content);
  success(await h.a.store.push());
  success(await h.b.store.pull());
  return h;
}
/** one of the two clones */
export type Clone = Awaited<ReturnType<typeof clonesWithUnits>>["a"];

/** archive a unit in a clone
 * @param operand - its name or its UID
 */
export function land(clone: Clone, operand: string, store: Store = clone.store): ReturnType<typeof runArchive> {
  return runArchive({ executor: storeOnlyTransition(store, clone.root), identity: "andrew", fs: { readdir: async () => [] }, clock: () => new Date("2026-10-14T12:00:00Z") }, { name: operand, prUrl: "https://github.com/o/r/pull/1" });
}

/** run another act once, right before a given call of the store
 * @param isMoment - whether this is the call, given how many batches have landed and how often the units were listed since
 */
export function actBefore(store: Store, isMoment: (operation: string, seen: { landed: number; listed: number; kinds: readonly string[] }) => boolean, act: () => Promise<unknown>): { store: Store; ran: () => boolean } {
  let landed = 0, listed = 0, ran = false;
  return { ran: () => ran, store: new Proxy(store, { get(target, key) {
    const value: unknown = Reflect.get(target, key, target);
    if (typeof value !== "function") return value;
    return async (input: { kind?: string; writes?: { reference: { kind: string } }[] } | undefined): Promise<unknown> => {
      const kinds = input?.writes?.map(({ reference }) => reference.kind) ?? (input?.kind === undefined ? [] : [input.kind]);
      if (!ran && isMoment(String(key), { landed, listed, kinds })) { ran = true; await act(); }
      const result: unknown = await value.call(target, input);
      if (key === "batch") landed += 1;
      if (key === "list" && landed > 0 && kinds.includes("work-item/meta")) listed += 1;
      return result;
    };
  } }) };
}
