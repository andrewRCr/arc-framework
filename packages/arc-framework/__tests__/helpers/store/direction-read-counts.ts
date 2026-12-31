/** a project with 10 shipped units and one with 1,000, each kept with an order and without one, and what a command asks of the
 * store and of Git in each */
import type { Channel } from "node:diagnostics_channel";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import type { Store } from "../../../src/lib/store/contract.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../../src/lib/store/default-ports.js";
import { contentParseChannel, decodeChannel, metadataParseChannel, objectReadChannel, type ObjectReadEvent } from "../../../src/lib/store/diagnostics.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../src/lib/store/identity.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText } from "../direction-document.js";
import { runHandlerAt } from "../handler.js";
import { makeGitExec } from "../integration.js";
import { copyPreparedRepository, PREPARED_REMOTE_PATH, type PreparedRepositoryTemplate } from "../prepared-repository.js";
import { dispatchRegisteredCli } from "../registered-cli.js";
import { removeGitBackedDirs } from "../temp-repo.js";
import { inboxCountSizes } from "./inbox-count-fixture.js";
import { seedPersonalAnswer } from "./personal-answer.js";
import { concern, FILE, inbox, INBOX, own, OWN_FILE, put } from "./projection/direction-clones.js";
import { readGitTrace } from "./read-session-cli.js";
import { settleTimingCheckouts, TIMING_CURRENT_UNIT } from "./ref-projection-timing-checkouts.js";
import type { ProjectionTimingCounts } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";
import { timingUnitCheckout } from "./timing-evidence-fixture.js";

/** the two sizes, which differ in their finished units alone. one unit under way has a linked checkout of its own. */
export const directionCountSizes: ProjectionTimingCounts = { ...inboxCountSizes, active: 3, baselineArchived: 10, archived: 1_000, linkedCheckouts: 1 };

/** how a project keeps its order: not at all, in a document with nothing to settle, or in the same document with two conflicts
 * open in it and two more units named that are being built */
export type Order = "none" | "settled" | "contested";

/** a unit that has not started, which the order puts first */
export const FIRST_UNIT = "timing-backlog-0000";
const FURTHER_UNITS = ["timing-active-0001", "timing-active-0002"] as const;
const settled = [outcomeText("aaaaaaaa", "Ready by spring"), entryText("a0000001", "First", [FIRST_UNIT]), entryText("a0000002", "Under way", [TIMING_CURRENT_UNIT]),
  entryText("a0000003", "Since shipped", ["timing-archive-0000"]), entryText("a0000004", "In doubt")].join("");
const DOCUMENTS = { settled, contested: `${settled}${entryText("a0000005", "Further work", FURTHER_UNITS)}` };

/** a project at one size, which holds a project inbox beside its order, and another clone of it */
export interface CountedProject {
  readonly root: string;
  readonly order: Order;
  /** whether the person who works in it keeps an order of their own too */
  readonly hasOwn: boolean;
  readonly store: Store;
  readonly clone: string;
  readonly other: Store;
  readonly cleanup: () => Promise<void>;
}

const storeAt = (checkoutRoot: string): Store => createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));

/** copy a prepared repository and give it an order
 * @param template - the repository, with units and no lists of its own
 */
export async function countedProject(template: PreparedRepositoryTemplate, order: Order): Promise<CountedProject> {
  if (template.shape.kind !== "multi-clone") throw new Error("A counted project needs a state remote and a linked checkout");
  const root = await copyPreparedRepository(template, template.shape), clone = await mkdtemp(join(tmpdir(), "arc-other-clone-"));
  const store = storeAt(root), other = storeAt(clone), project = { root, order, hasOwn: false, store, clone, other, cleanup: () => removeGitBackedDirs([root, clone]) };
  await put(store, inbox, concern("First"));
  for (const name of [TIMING_CURRENT_UNIT, ...FURTHER_UNITS]) {
    await put(store, recordReferences["work-item/task-list"](OwnerIdentitySchema.parse({ type: "work-item", name })), "# Tasks\n\n### `[ ]` **1.a Write it**\n");
  }
  if (order !== "none") await put(store, directionReference, DOCUMENTS[order]);
  if (order === "contested") await fileConflicts(store, directionConflict("one", "a0000003"), directionConflict("two", "a0000004"));
  await settleProject(project);
  await makeGitExec(clone)("git", ["clone", "--quiet", join(root, PREPARED_REMOTE_PATH), "."]);
  const settings = { "arc.identity": "andrew", "user.name": "Another person", "user.email": "another@example.test", "remote.origin.arc-state": "push" };
  for (const [name, value] of Object.entries(settings)) await makeGitExec(clone)("git", ["config", name, value]);
  // a store loads its backend at its first use, which has to come before a command loads every module anew
  success(await other.pull());
  return project;
}

/** give a project's person an order of their own beside the project's, which both of their clones publish */
export async function withOwnOrder(project: CountedProject): Promise<CountedProject> {
  for (const checkout of [project.root, project.clone]) {
    const git = async (...args: string[]) => (await makeGitExec(checkout)("git", args)).stdout.trim();
    await seedPersonalAnswer(checkout, await git("rev-parse", "--path-format=absolute", "--git-common-dir"), "andrew", await git("remote", "get-url", "--push", "origin"));
  }
  await put(project.store, own, DOCUMENTS.settled);
  return { ...project, hasOwn: true };
}

/** publish what a project holds and lay it in every checkout, so that a command finds nothing left to do */
export async function settleProject({ root, store }: Pick<CountedProject, "root" | "store">): Promise<void> {
  success(await store.push());
  await settleTimingCheckouts(root);
}

/** the checkout of the unit that has one of its own */
export const unitCheckout = ({ root }: CountedProject): string => timingUnitCheckout(root, TIMING_CURRENT_UNIT);

/** the lists that a change is made to: the project inbox, and each order that there is */
const changedLists = ({ order, hasOwn }: CountedProject): readonly { reference: RecordReference; path: string }[] =>
  [{ reference: inbox, path: INBOX }, ...order === "none" ? [] : [{ reference: directionReference, path: FILE }], ...hasOwn ? [{ reference: own, path: OWN_FILE }] : []];
/** give a list's first entry another title */
const retitle = (text: string, title: string): string => text.replace(/(?<=^### (?:\*\*)?)[\w-]+/mu, title);

async function changeStored(project: CountedProject, store: Store, title: string): Promise<void> {
  for (const { reference } of changedLists(project)) await put(store, reference, retitle(success(await store.read({ reference })).content, title));
}

/** what can happen to a project's lists before a command runs. each change is made to the project inbox too, so that a project
 * without an order has as much to do. */
export const CHANGES = {
  "edited in the checkout": async (project: CountedProject, title: string) => {
    for (const { path } of changedLists(project)) await writeFile(join(project.root, path), retitle(await readFile(join(project.root, path), "utf8"), title));
  },
  "stored by another checkout": async (project: CountedProject, title: string) => { await changeStored(project, project.store, title); },
  "published from another clone": async (project: CountedProject, title: string) => {
    success(await project.other.pull());
    await changeStored(project, project.other, title);
    success(await project.other.push());
  },
} as const;

/** expect that a change has reached the store and the file of each list */
export async function expectChanged(project: CountedProject, title: string): Promise<void> {
  for (const { reference, path } of changedLists(project)) {
    expect(success(await project.store.read({ reference })).content, reference.kind).toContain(title);
    expect(await readFile(join(project.root, path), "utf8"), path).toContain(title);
  }
}

/** how often each thing happened, by its name */
export type Counts = Readonly<Record<string, number>>;

/** the parts of a query that say what it is about */
interface QueryInput {
  readonly reference?: Pick<RecordReference, "kind">;
  readonly references?: readonly Pick<RecordReference, "kind">[];
  readonly writes?: readonly { readonly reference: Pick<RecordReference, "kind"> }[];
  readonly slugs?: readonly string[];
  readonly kind?: string;
  readonly family?: string;
}

/** name a query for each record it is about, or for the kind or family that it goes through, and never by an ID or a version */
function nameQuery(operation: string, { reference, references, writes, slugs, kind, family }: QueryInput = {}): string[] {
  const records = reference === undefined ? references ?? writes?.map(write => write.reference) : [reference];
  const subjects = records?.map(record => record.kind) ?? slugs?.map(() => "slug") ?? [kind ?? family ?? ""];
  return subjects.map(subject => `${operation} ${subject}`.trimEnd());
}

/** give a store that lists every query made of it, one that the store answers from memory included */
export function watchQueries(store: Store, made: string[]): Store {
  return new Proxy(store, { get(target, key) {
    const value: unknown = Reflect.get(target, key, target);
    if (typeof value !== "function") return value;
    return (...input: unknown[]): unknown => {
      made.push(...nameQuery(String(key), input[0] as QueryInput | undefined));
      return value.apply(target, input) as unknown;
    };
  } });
}

/** the work that Git and the store's parsers do for a command. a record read again in one session adds nothing here. */
const WORK_CHANNELS: Readonly<Record<string, { readonly channel: Channel; readonly weigh: (event: unknown) => number }>> = {
  objectsRead: { channel: objectReadChannel, weigh: event => (event as ObjectReadEvent).count },
  decodes: { channel: decodeChannel, weigh: () => 1 },
  metadataParses: { channel: metadataParseChannel, weigh: () => 1 },
  contentParses: { channel: contentParseChannel, weigh: () => 1 },
};

/** run a registered command to its end, hold it to exit 0, and count the work it took */
export async function countWork(checkout: string, args: readonly string[]): Promise<{ readonly work: Counts; readonly result: unknown }> {
  const directory = await mkdtemp(join(tmpdir(), "arc-count-trace-")), trace = join(directory, "git.jsonl");
  const work: Record<string, number> = { gitStarts: 0 };
  const stops = Object.entries(WORK_CHANNELS).map(([name, { channel, weigh }]) => {
    const count = (event: unknown): void => { work[name] = (work[name] ?? 0) + weigh(event); };
    work[name] = 0;
    channel.subscribe(count);
    return () => { channel.unsubscribe(count); };
  });
  try {
    await writeFile(trace, "");
    const run = await runHandlerAt(checkout, () => dispatchRegisteredCli(["--no-input", ...args, "--json"]),
      { env: { GIT_TRACE2_EVENT: trace, ARC_DISABLE_UPDATE_CHECKS: "1", FORCE_COLOR: "0" } });
    expect(run.exitCode, run.stderr).toBe(0);
    // a process that another Git process started has its parent's ID before its own
    work.gitStarts = (await readGitTrace(trace)).filter(({ event, sid }) => event === "start" && !sid.includes("/")).length;
    return { work, result: JSON.parse(run.stdout) };
  } finally {
    for (const stop of stops) stop();
    await rm(directory, { recursive: true, force: true });
  }
}

/** count how often each name is listed */
export function tally(names: readonly string[]): Counts {
  const counts: Record<string, number> = {};
  for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
  return counts;
}

/** what one count has beyond another, less what it lacks. a name whose number is the same in both is left out. */
export function beyond(counts: Counts, base: Counts): Counts {
  const names = [...new Set([...Object.keys(counts), ...Object.keys(base)])].sort();
  return Object.fromEntries(names.map(name => [name, (counts[name] ?? 0) - (base[name] ?? 0)] as const).filter(([, difference]) => difference !== 0));
}
