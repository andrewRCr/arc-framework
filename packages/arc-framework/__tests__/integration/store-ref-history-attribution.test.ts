/** a history read that asks is told who saved each version and when, from the commits it already holds */
import { expect, it } from "vitest";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";
import { RecordReferenceSchema, type RecordReference } from "../../src/lib/store/index.js";
import { createRefStore } from "../../src/lib/store/create.js";

const reference = RecordReferenceSchema.parse({ kind: "personal/document", owner: { type: "person", name: "andrew" }, key: "scratch/notes.md" });
const provenance = { verb: "test-write", lifecycleAction: "edit" };

/** save the record a number of times, each version by the actor its turn names */
async function savedVersions(versions: number, actor = (turn: number): string => `writer-${String(turn)}`) {
  const f = await createRefReadFixture();
  for (let turn = 0; turn < versions; turn += 1) {
    const store = createRefStore({ ...f.ports, actor: async () => actor(turn) });
    const before = turn === 0 ? null : success(await store.read({ reference })).version;
    success(await store.write({ action: "put", reference, expected: before, content: `version ${String(turn)}\n`, provenance }));
  }
  return f;
}

/** each commit of the record's ref, newest first: the person Git recorded and the time */
async function commitsOf(f: Awaited<ReturnType<typeof savedVersions>>): Promise<{ email: string; date: string }[]> {
  const log = await f.exec("git", ["log", "--format=%ce %ct", "refs/arc/user/andrew/personal"]);
  return log.stdout.trim().split("\n").map(line => {
    const [email = "", seconds] = line.split(" ");
    return { email, date: new Date(Number(seconds) * 1000).toISOString() };
  });
}

it("names who saved each version and when, only for a read that asks", async () => {
  const f = await savedVersions(3), commits = await commitsOf(f);
  const asked = success(await f.store.history({ reference, attribution: true }));
  expect(asked.map(({ author, date }) => ({ author, date }))).toEqual(
    ["writer-2", "writer-1", "writer-0"].map((author, at) => ({ author, date: commits[at]?.date })));
  const plain = success(await f.store.history({ reference }));
  expect(plain.flatMap(entry => Object.keys(entry)).filter(key => key === "author" || key === "date")).toEqual([]);
  expect(plain).toEqual(asked.map(entry => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "author" && key !== "date"))));
}, 60_000);

it("names the person Git recorded for a version whose commit names no actor", async () => {
  const f = await savedVersions(1), ref = "refs/arc/user/andrew/personal";
  const tree = (await f.exec("git", ["rev-parse", `${ref}^{tree}`])).stdout.trim();
  const plain = (await f.exec("git", ["commit-tree", tree, "-m", "Saved by hand"])).stdout.trim();
  await f.exec("git", ["update-ref", ref, plain]);
  const [commit] = await commitsOf(f);
  expect(success(await f.store.history({ reference, attribution: true }))).toMatchObject([{ author: commit?.email, date: commit?.date }]);
}, 60_000);

/** the Git processes that one read of the record's history starts */
async function processesOf(f: Awaited<ReturnType<typeof savedVersions>>, input: { reference: RecordReference; attribution?: true }): Promise<number> {
  const before = f.processes();
  success(await f.store.history(input));
  return f.processes() - before;
}

it("starts no Git process of its own for them, however long the history", async () => {
  const short = await savedVersions(2), long = await savedVersions(30);
  const counts = [await processesOf(short, { reference }), await processesOf(short, { reference, attribution: true }),
    await processesOf(long, { reference }), await processesOf(long, { reference, attribution: true })];
  expect(counts[0]).toBeGreaterThan(0);
  expect(new Set(counts).size).toBe(1);
}, 120_000);
