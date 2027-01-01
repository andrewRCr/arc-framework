/** count what a command reads, telling the names of finished Errands' autonomy records apart from their content */
import { expect } from "vitest";
import { createDefaultRefStorePorts } from "../../../src/lib/store/index.js";
import type { ObjectReadEvent } from "../../../src/lib/store/diagnostics.js";
import { makeGitExec } from "../integration.js";
import { finishedNames, finishedQuarterRef, otherClone, type FinishedErrandSet } from "./finished-errand-fixture.js";

/** a finished Errand's folder in the archive, such as `finished-0001-1a2b3c4d/autonomy-log-<uid>.md` */
const recordName = /autonomy-(?:grant|log)-[0-9a-f-]{36}\.(?:json|md)/gu;
/** how many Errands each of the two compared archives holds */
export const finishedCounts = { small: 6, large: 12 } as const;
type Size = keyof typeof finishedCounts;
/** each of the two archives with the records and without them */
export const finishedSets: readonly FinishedErrandSet[] = (Object.keys(finishedCounts) as Size[])
  .flatMap(size => [true, false].map(withRecords => ({ count: finishedCounts[size], withRecords })));

const formatKeys = ["work-item/autonomy-grant", "work-item/autonomy-log"].map(kind => JSON.stringify({ kind }));
/** a tree entry holds its mode and a space, the name, a zero byte and a SHA-1 */
const treeEntryBytes = "100644 ".length + 1 + 20;

export interface StateReads {
  /** Git processes the command started, without the ones Git starts itself */
  readonly gitStarts: number;
  /** objects read, each as often as it was read */
  readonly objects: number;
  readonly bytes: number;
  /** the part of those bytes that names the two records: their entries in folder listings and in folder metadata */
  readonly nameBytes: number;
  /** each read of a grant's or log's content, by the Errand that owns it, and the bytes of those reads */
  readonly opened: readonly string[];
  readonly openedBytes: number;
  /** how often each finished Errand's folder metadata was read, by its name */
  readonly listings: ReadonlyMap<string, number>;
  /** how often the name of each one's grant or log was read in a folder listing */
  readonly named: ReadonlyMap<string, number>;
}

interface StoredObject { readonly type: string; readonly bytes: Buffer }

async function storedObjects(root: string, names: readonly string[]): Promise<Map<string, StoredObject>> {
  const { rawExec } = createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null });
  const output = Buffer.from((await rawExec(["cat-file", "--batch"], { input: Buffer.from(`${names.join("\n")}\n`) })).stdout);
  const objects = new Map<string, StoredObject>();
  for (let at = 0; at < output.length;) {
    const end = output.indexOf(10, at), [name, type, size] = output.subarray(at, end).toString("utf8").split(" ");
    if (!name || !type || size === undefined) throw new Error(`A measured object is missing: ${String(name)}`);
    objects.set(name, { type, bytes: output.subarray(end + 1, end + 1 + Number(size)) });
    at = end + 2 + Number(size);
  }
  return objects;
}

/** the path each object was first stored under, in the repository and in its other clone */
async function storedPaths(root: string): Promise<Map<string, string>> {
  const paths = new Map<string, string>();
  for (const cwd of [otherClone(root), root]) {
    const { stdout } = await makeGitExec(cwd)("git", ["rev-list", "--objects", "--all"]);
    for (const line of stdout.split("\n")) if (line.includes(" ")) paths.set(line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1));
  }
  return paths;
}

function treeRecordNames(bytes: Buffer): string[] {
  return [...bytes.toString("latin1").matchAll(recordName)].map(([name]) => name);
}

function addOne(times: Map<string, number>, name: string | undefined): void {
  if (name !== undefined) times.set(name, (times.get(name) ?? 0) + 1);
}

function metadataNameBytes(bytes: Buffer): number {
  const text = bytes.toString("utf8");
  return formatKeys.reduce((total, key) => total + (text.includes(JSON.stringify(key)) ? `${JSON.stringify(key)}:1,`.length : 0), 0);
}

/** sort one command's reads by what they show of the finished Errands' grants and logs */
export async function stateReads(root: string, run: { readonly gitStarts: number; readonly reads: readonly ObjectReadEvent[] }): Promise<StateReads> {
  const read = run.reads.flatMap(({ objects }) => objects);
  const [stored, paths] = [await storedObjects(root, [...new Set(read.map(({ name }) => name))]), await storedPaths(root)];
  const owners = await recordOwners(root);
  const totals = { gitStarts: run.gitStarts, objects: read.length, bytes: 0, nameBytes: 0, opened: [] as string[], openedBytes: 0, listings: new Map<string, number>(),
    named: new Map<string, number>() };
  for (const { name, size } of read) {
    const object = stored.get(name), path = paths.get(name) ?? "";
    if (!object || object.bytes.length !== size) throw new Error(`Object ${name} was not reported at its stored size`);
    totals.bytes += size;
    if (object.type === "tree") for (const record of treeRecordNames(object.bytes)) {
      totals.nameBytes += record.length + treeEntryBytes;
      addOne(totals.named, owners.get(record));
    }
    if (object.type !== "blob") continue;
    const owner = owners.get(name);
    if (owner !== undefined) { totals.opened.push(owner); totals.openedBytes += size; }
    if (!/(?:^|\/)metadata-[0-9a-f-]{36}\.json$/u.test(path)) continue;
    totals.nameBytes += metadataNameBytes(object.bytes);
    addOne(totals.listings, /"slug":"(finished-\d+)"/u.exec(object.bytes.toString("utf8"))?.[1]);
  }
  return totals;
}

/** the Errand that keeps each grant and log in the archive, by the name of its content and by the name of its file */
async function recordOwners(root: string): Promise<Map<string, string>> {
  const { stdout } = await makeGitExec(root)("git", ["ls-tree", "-r", "--format=%(objectname) %(path)", finishedQuarterRef]);
  return new Map(stdout.split("\n").flatMap(line => {
    const [, content, owner, file] = /^(\S+) (.+)-[0-9a-f]{8}\/(autonomy-(?:grant|log)-.+)$/u.exec(line) ?? [];
    return content && owner && file ? [[content, owner] as const, [file, owner] as const] : [];
  }));
}

/** one command's reads at both sizes, with the finished Errands' grants and logs and without */
export type MeasuredReads = Record<Size, { readonly kept: StateReads; readonly plain: StateReads }>;

/** measure one command on a copy of each archive, in turn where the command runs in this process */
export async function measureFinishedSets(measure: (set: FinishedErrandSet) => Promise<StateReads>, { inTurn = false } = {}): Promise<MeasuredReads> {
  const reads: StateReads[] = [];
  if (inTurn) for (const set of finishedSets) reads.push(await measure(set));
  else reads.push(...await Promise.all(finishedSets.map(measure)));
  const [smallKept, smallPlain, largeKept, largePlain] = reads;
  if (!smallKept || !smallPlain || !largeKept || !largePlain) throw new Error("A set of finished Errands was not measured");
  return { small: { kept: smallKept, plain: smallPlain }, large: { kept: largeKept, plain: largePlain } };
}

/** how often each finished Errand a command is not about was read, which is one number when none is treated apart */
function timesEach(times: ReadonlyMap<string, number>, subjects: readonly string[]): number[] {
  return [...new Set([...times].filter(([name]) => !subjects.includes(name)).map(([, each]) => each))].sort((left, right) => left - right);
}

/** a read that opens the grant and log of every finished Errand, so that each one more adds to every command that makes it */
export interface GrowingRead {
  readonly loads: string;
  readonly source: string;
  /** the change that ends it */
  readonly repair: string;
}

export interface ExpectedReads {
  /** Errands the command itself ends, takes in or merges. it opens their grant and log, and the same ones whatever else has finished. */
  readonly subjects?: readonly string[];
  /** the growing reads the command makes, each of which opens every other finished Errand's grant and log once */
  readonly growing?: readonly GrowingRead[];
  /** Git processes the command starts for each finished Errand, whether or not it keeps the records */
  readonly gitStartsEach?: number;
}

/**
 * the records add their names alone, in as many listings for twice as many Errands, beside what the case expects to be
 * opened. each expectation has to hold as it stands, so a read that is repaired fails here until nothing expects it.
 */
export function expectNamesAlone(measured: MeasuredReads, { subjects = [], growing = [], gitStartsEach = 0 }: ExpectedReads = {}): void {
  const { small, large } = measured, listed = growing.map(({ source, loads, repair }) => `${source} loads ${loads}, until: ${repair}`).join("; ");
  for (const size of ["small", "large"] as const) {
    const { kept, plain } = measured[size], opened = new Map<string, number>();
    for (const name of kept.opened) addOne(opened, name);
    const others = growing.length === 0 ? [] : finishedNames(finishedCounts[size]).filter(name => !subjects.includes(name));
    expect(Object.fromEntries([...opened].filter(([name]) => !subjects.includes(name))), `Grants and logs opened by growing reads (listed: ${listed || "none"})`)
      .toEqual(Object.fromEntries(others.map(name => [name, growing.length])));
    expect([...opened.keys()].filter(name => subjects.includes(name)).sort(), "Errands whose own grant or log was opened").toEqual([...subjects].sort());
    expect(plain.opened, "Grants and logs opened where none is kept").toEqual([]);
    expect({ gitStarts: kept.gitStarts - plain.gitStarts, objects: kept.objects - plain.objects,
      bytes: kept.bytes - kept.nameBytes - (plain.bytes - plain.nameBytes) }, "Added beyond the names")
      .toEqual({ gitStarts: 0, objects: kept.opened.length, bytes: kept.openedBytes });
    expect(kept.nameBytes > plain.nameBytes, "Names read where the Errands are listed").toBe(kept.listings.size + kept.named.size > 0);
    expect(timesEach(plain.listings, subjects), "Listings without the records").toEqual(timesEach(kept.listings, subjects));
  }
  const own = ({ kept }: MeasuredReads[Size]) => kept.opened.filter(name => subjects.includes(name)).sort();
  expect(own(large), "Opened at both sizes").toEqual(own(small));
  expect(large.kept.gitStarts - small.kept.gitStarts, "Git starts added by more finished Errands")
    .toBe(gitStartsEach * (finishedCounts.large - finishedCounts.small));
  for (const read of ["listings", "named"] as const) {
    expect(timesEach(large.kept[read], subjects), `Times each finished Errand is read (${read})`).toEqual(timesEach(small.kept[read], subjects));
  }
}
