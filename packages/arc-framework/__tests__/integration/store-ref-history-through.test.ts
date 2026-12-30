/** a history read that may stop at one state gives the newest part of the whole history, and all of it when the state isn't there */
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { objectsRead } from "../helpers/store/objects-read.js";
import { damageLooseObject } from "../helpers/store/ref-plant.js";
import { seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";
import { renderStoreCommitMessage } from "../../src/lib/store/commit-provenance.js";
import { RecordVersionSchema, type StoreRecord } from "../../src/lib/store/index.js";
import { gitBlobId } from "../../src/lib/store/projection/blob-id.js";
import { timeLimit } from "../helpers/time-limit.js";

interface Landed { readonly name: string; readonly content: string; readonly parents: readonly string[] }
const ref = "refs/arc/user/test-user/personal";

/** land a whole graph of versions on the record's ref in one git call, the last one as its tip */
async function land(f: RefConformanceFixture, record: StoreRecord, history: readonly Landed[]): Promise<void> {
  const first = (await f.ports.exec("git", ["rev-parse", ref], { cwd: f.root })).stdout.trim();
  const marks = new Map(history.map(({ name }, at) => [name, `:${String(at + 1)}`]));
  const data = (text: string): string => `data ${String(Buffer.byteLength(text))}\n${text}\n`;
  const commits = history.map(({ name, content, parents }, at) => [
    `commit refs/heads/planted\nmark ${marks.get(name) ?? ""}\ncommitter Fixture <fixture@example.test> ${String(1_700_000_000 + at)} +0000\n`,
    data(renderStoreCommitMessage({ ...testProvenance, lifecycleAction: name }, record.reference, randomUUID())),
    ...parents.map((parent, index) => `${index === 0 ? "from" : "merge"} ${marks.get(parent) ?? first}\n`),
    `M 100644 inline test-user/${String(record.reference.key)}.test-user\n`, data(content)].join(""));
  await f.ports.rawExec(["-c", "fastimport.unpackLimit=1000", "fast-import", "--quiet", "--force"], { cwd: f.root, input: Buffer.from(commits.join("\n")) });
  await f.ports.exec("git", ["update-ref", ref, "refs/heads/planted"], { cwd: f.root });
}

/** two lines of work that split and merge: some merges take a side, some write their own content, and some content returns */
function branchingHistory(): Landed[] {
  const history: Landed[] = [];
  let tip = "first";
  for (let round = 0; round < 5; round += 1) {
    const at = (name: string): string => `${name}-${String(round)}`;
    const plain = (name: string, parent: string, content = `${at(name)}\n`): void => { history.push({ name: at(name), content, parents: [parent] }); };
    plain("before", tip);
    plain("left", at("before"));
    plain("right", at("before"), round % 2 === 0 ? "returning\n" : undefined);
    plain("right-later", at("right"));
    const merged = [`${at("left")}\n`, `${at("right-later")}\n`, `${at("merge")}\n`][round % 3] ?? "";
    history.push({ name: at("merge"), content: merged, parents: [at("left"), at("right-later")] });
    tip = at("merge");
  }
  return history;
}

it("gives the newest part of a branching history down to any version or content, and all of it for one it never held", async () => {
  const f = await createRefFixture(), record = await seed(f, f.reference("personal/document"), "first\n"), { reference } = record;
  await land(f, record, branchingHistory());
  const whole = success(await f.store.history({ reference }));
  expect(whole.length).toBeGreaterThan(20);
  let partial = 0;
  for (const { version, content } of whole) {
    if (version === null || content === null) throw new Error("The planted history removes nothing");
    const byVersion = success(await f.store.history({ reference, through: { version } }));
    expect(byVersion.map(entry => entry.version)).toContain(version);
    expect(byVersion).toEqual(whole.slice(0, byVersion.length));
    expect(success(await f.store.history({ reference, through: { blob: gitBlobId(content, "sha1") } }))).toEqual(byVersion);
    if (byVersion.length < whole.length) partial += 1;
  }
  expect(partial).toBeGreaterThan(5);
  expect(success(await f.store.history({ reference, through: { version: RecordVersionSchema.parse("never-held") } }))).toEqual(whole);
  expect(success(await f.store.history({ reference, through: { blob: gitBlobId("never held\n", "sha1") } }))).toEqual(whole);
}, timeLimit("derived65685ms"));

it("lands stale writes from near and far behind when a much older version is damaged, and refuses one that needs that version", async () => {
  const f = await createRefFixture(), oldest = await seed(f, f.reference("personal/document"), "top\n\nmiddle\n\noldest\n"), { reference } = oldest;
  const versions = Array.from({ length: 20 }, (_, at) => ({ name: `version-${String(at)}`, content: `top\n\nmiddle\n\nversion ${String(at)}\n`,
    parents: [at === 0 ? "first" : `version-${String(at - 1)}`] }));
  await land(f, oldest, versions);
  const base = success(await f.store.read({ reference }));
  success(await f.store.write(update(f, base, base.content.replace("version 19", "version 20"))));
  // more versions behind than the first stretch a search reads
  const far = success(await f.store.history({ reference })).find(entry => entry.content === versions[9]?.content);
  if (!far?.version || far.content === null) throw new Error("The planted history lost a version");
  await damageLooseObject(f.root, gitBlobId(oldest.content, "sha1"));
  success(await f.store.write(update(f, base, base.content.replace("top", "changed from the stale copy"))));
  expect(success(await f.store.read({ reference })).content).toBe("changed from the stale copy\n\nmiddle\n\nversion 20\n");
  success(await f.store.write(update(f, { ...base, version: far.version }, far.content.replace("middle", "changed from far behind"))));
  expect(success(await f.store.read({ reference })).content).toBe("changed from the stale copy\n\nchanged from far behind\n\nversion 20\n");
  expect(await f.store.write(update(f, oldest, "changed from the oldest copy\n\nmiddle\n\noldest\n"))).toMatchObject({ status: "refused" });
}, timeLimit("derived65685ms"));

/** clones that each changed the record before any of them synced, then merged one after another, and a last plain change */
function mergesInTurn(clones: number): Landed[] {
  const names = Array.from({ length: clones }, (_, at) => String(at));
  return [{ name: "published", content: "published\n", parents: ["first"] },
    ...names.map(at => ({ name: `clone-${at}`, content: `clone ${at}\n`, parents: ["first"] })),
    ...names.map((at, index) => ({ name: `merge-${at}`, content: `merge ${at}\n`, parents: [`clone-${at}`, index === 0 ? "published" : `merge-${String(index - 1)}`] })),
    { name: "latest", content: "latest\n", parents: [`merge-${String(clones - 1)}`] }];
}

it("reads as little for a recent state behind a long run of merges, and none of what those merges brought together", async () => {
  const counts = [];
  for (const clones of [10, 20]) {
    const f = await createRefFixture(), record = await seed(f, f.reference("personal/document"), "first\n"), { reference } = record;
    await land(f, record, mergesInTurn(clones));
    const whole = success(await f.store.history({ reference }));
    expect(whole.slice(0, 3).map(entry => entry.content)).toEqual(["latest\n", `merge ${String(clones - 1)}\n`, `merge ${String(clones - 2)}\n`]);
    await damageLooseObject(f.root, gitBlobId(`clone ${String(clones - 1)}\n`, "sha1"));
    const version = whole[1]?.version;
    if (!version) throw new Error("The last merge has no version");
    counts.push(await objectsRead(f.ports, async store => {
      const recent = success(await store.history({ reference, through: { version } }));
      expect(recent).toEqual(whole.slice(0, recent.length));
      expect(recent.length).toBeGreaterThan(1);
    }));
    expect(await f.store.history({ reference })).toMatchObject({ status: "refused" });
  }
  expect(counts[1]).toBe(counts[0]);
}, timeLimit("derived65685ms"));
