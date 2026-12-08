/** Repositories that size the two per-item reconcile loops, and a count of the Git processes each loop's own store calls start. */
import { AsyncLocalStorage } from "node:async_hooks";
import { ChildProcess } from "node:child_process";
import { basename } from "node:path";
import { onTestFinished } from "vitest";
import { makeGitExec } from "../integration.js";
import { createRefTestRepository } from "./ref-plant.js";
import { makeMetaFixture } from "../meta-fixture.js";
import { buildExecutor, openDefaultStore } from "../../../src/handlers/lifecycle-shared.js";
import { composeSessionInitStatus } from "../../../src/handlers/status.js";
import { createSessionStatusContext } from "../../../src/handlers/status/session-context.js";
import { createStore } from "../../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../../src/lib/store/default-ports.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences, type RecordReference } from "../../../src/lib/store/identity.js";
import { projectIdentityRecord } from "../../../src/lib/store/project-identity.js";
import { workUnitMetaPath } from "../../../src/lib/store/lifecycle-write.js";
import type { Store } from "../../../src/lib/store/contract.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { createRawGitExec, createUserIOContext } from "../../../src/lib/io-context.js";

/** The per-item loops a count can scope to, by the function that runs them. */
export type ReconcileLoop = "revalidateLifecycleRecords" | "artifactAliasTransitions";

/** How large each loop's input is: other work units, distinct words in the current unit's notes, and its companions. */
export interface LoopWorkloadSize { units: number; words: number; companions: number }

/** A repository whose store holds the sized work units, with the current one claimed by the checkout. */
export interface LoopWorkload {
  root: string; store: Store; current: StoreRecord; slug: string;
}

const provenance = { verb: "test-write", lifecycleAction: "edit" };
const identity = "andrew";
const inbox = "# Inbox\n\n## Work Unit\n\n### **Follow up**\n\n- _WU_Target:_ `unit-0`\n- _Id:_ `12345678`\n";
const memory = "# Working Memory\n\n## Memories\n\n**Keep the first unit in view:**\n_Remove when:_ `unit-0` ends.\n\nNotes on unit-0.\n";

/**
 * Build a repository whose state the store a command composes holds: `units` other work units, a current unit whose
 * notes carry `words` distinct words and which owns `companions` companion records, the person's inbox and working
 * memory, and the checkout's claim on the current unit.
 */
export async function createLoopWorkload(size: LoopWorkloadSize): Promise<LoopWorkload> {
  const repo = await createRefTestRepository();
  onTestFinished(repo.cleanup);
  await repo.exec("git", ["config", "arc.identity", identity]);
  const store = createStore(createDefaultStorePorts({ checkoutRoot: repo.root }));
  const project = projectIdentityRecord("34567890-1234-4234-8234-123456789abc");
  await put(store, project.reference, project.content);
  for (let index = 0; index < size.units; index += 1) await put(store, workItem(`unit-${index}`), makeMetaFixture(`unit-${index}`), true);
  const slug = "current-unit";
  const current = await put(store, workItem(slug), makeMetaFixture(slug), true);
  const words = Array.from({ length: size.words }, (_, index) => `word${index}`).join(" ");
  await put(store, recordReferences["work-item/notes"](current.reference.owner), `# Notes\n\n${words}\n`);
  for (let index = 0; index < size.companions; index += 1) {
    await put(store, RecordReferenceSchema.parse({ ...current.reference, kind: "work-item/companion", key: `extra-${index}` }), `Companion ${index}.\n`);
  }
  const person = OwnerIdentitySchema.parse({ type: "person", name: identity });
  await put(store, recordReferences["personal/inbox"](person), inbox);
  await put(store, recordReferences["personal/working-memory"](person), memory);
  const owner = current.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("The current work unit has no UID");
  await writeWorktreeMarker(repo.root, { spawnedByArc: false, createdFor: { kind: "work-unit", name: slug, uid: owner.uid },
    spawningIdentity: identity, createdAt: "2026-12-08T00:00:00Z" });
  return { root: repo.root, store, current, slug };
}

/** The store a measured command builds when nothing is injected: session start's status context, publication's verb store. */
export async function openCommandStore({ root }: LoopWorkload, command: "session" | "publication"): Promise<Store> {
  const exec = makeGitExec(root);
  if (command === "publication") return openDefaultStore(root, exec);
  const raw = createRawGitExec(root);
  const { store } = await createSessionStatusContext(root, exec, raw, raw);
  if (store === undefined) throw new Error("The session status context composed no store");
  return store;
}

/** Run the session-init composition with the measured store in its operational context. */
export async function composeLoopSession({ root, store }: LoopWorkload) {
  const exec = makeGitExec(root), raw = createRawGitExec(root);
  const context = await createSessionStatusContext(root, exec, raw, raw, undefined, { store });
  return (await composeSessionInitStatus(context)).result;
}

/** Bind publication's reconcile ceremony through the command's executor and the fixture's current record. */
export async function composeLoopPublication({ root, store, current, slug }: LoopWorkload) {
  const io = { ...createUserIOContext(), exec: makeGitExec(root) };
  const { executor } = await buildExecutor({ identity, cwd: root, io, store,
    defaultStoreBinding: { store, reopen: openDefaultStore } });
  return { reconcile: executor.currentWuReconcile,
    op: { slug, metaPath: await workUnitMetaPath(root, current), reference: current.reference } };
}

/** What one loop's own store calls started while `run` ran, and how many items those calls carried. */
export interface LoopStarts<T> { result: T; starts: number; calls: number; items: number }

/**
 * Run `run` over a pass-through view of `store` and count the Git processes started inside the store calls made from
 * `loop`. Hiding the optional batch methods exercises the same loop's single-call fallback.
 */
export async function countLoopStarts<T>(store: Store, loop: ReconcileLoop, run: (store: Store) => Promise<T>,
  hideBatchMethods = false): Promise<LoopStarts<T>> {
  const scope = new AsyncLocalStorage<true>();
  let starts = 0, calls = 0, items = 0;
  const view = new Proxy(store, {
    get(target, property, receiver) {
      if (hideBatchMethods && (property === "readMany" || property === "lookupSlugs")) return undefined;
      const member: unknown = Reflect.get(target, property, receiver);
      if (typeof member !== "function") return member;
      return (...args: unknown[]) => {
        if (!calledFrom(loop)) return Reflect.apply(member, target, args);
        calls += 1;
        items += itemCount(args[0]);
        return scope.run(true, () => Reflect.apply(member, target, args));
      };
    },
  });
  // Every asynchronous child process, execa's and the batch readers' alike, starts through this internal method.
  const prototype = ChildProcess.prototype as unknown as { spawn: (this: unknown, options: { file?: unknown }) => unknown };
  const spawn = prototype.spawn;
  prototype.spawn = function (options) {
    if (scope.getStore() === true && /^git(\.exe)?$/iu.test(basename(String(options.file)))) starts += 1;
    return spawn.call(this, options);
  };
  try { return { result: await run(view), starts, calls, items }; }
  finally { prototype.spawn = spawn; }
}

function calledFrom(loop: ReconcileLoop): boolean {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = Infinity;
  try { return new RegExp(`\\b${loop}\\b`, "u").test(new Error().stack ?? ""); }
  finally { Error.stackTraceLimit = limit; }
}

function itemCount(input: unknown): number {
  if (typeof input !== "object" || input === null) return 1;
  const batch = input as { references?: readonly unknown[]; slugs?: readonly unknown[] };
  return batch.references?.length ?? batch.slugs?.length ?? 1;
}

function workItem(name: string): RecordReference {
  return RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
}

async function put(store: Store, reference: RecordReference, content: string, active = false): Promise<StoreRecord> {
  const written = await store.write({ action: "put", reference, expected: null, content, provenance,
    ...(active ? { placement: { kind: "active" as const } } : {}) });
  if (written.status === "refused") throw new Error(`${written.refusal.code}: ${written.refusal.condition}`);
  const read = await store.read({ reference: written.result.reference });
  if (read.status === "refused") throw new Error(`${read.refusal.code}: ${read.refusal.condition}`);
  return read.result;
}
