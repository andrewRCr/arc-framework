/** saving from a stale copy reads the record's history back to the copy's base, however many versions lie before it */
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createAdoptionFixture } from "../helpers/store/projection/adoption-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, recordReferences, type Store } from "../../src/lib/store/index.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";

type Fixture = Awaited<ReturnType<typeof createAdoptionFixture>>;

function inbox(observations: readonly string[]): string {
  const entries = observations.map((observation, at) =>
    `### \`[ ]\` **Entry ${String(at)}**\n\n- _Id:_ \`abc0000${String(at)}\`\n\n- _Observation:_ ${observation}\n`);
  return `# User Inbox\n\n## Errand\n\n${entries.join("\n")}\n## Work Unit\n\n---\n`;
}

/** count the objects a step reads through git's batch reader, through a store of its own so nothing is held from before */
async function objectsRead(h: Fixture, step: (store: Store) => Promise<unknown>): Promise<number> {
  let objects = 0;
  await step(createRefStore({ ...h.f.ports, rawExec: (args, options) => {
    if (args.includes("--batch")) objects += Buffer.from(options?.input ?? "").toString("utf8").split("\n").filter(Boolean).length;
    return h.f.ports.rawExec(args, options);
  } }));
  return objects;
}

/** what each kind of stale save reads, for an inbox that already has the given number of versions */
async function staleSaves(versions: number) {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" });
  const refresh = async (store: Store = h.f.store): Promise<void> => {
    expect(await startProjection({ checkout: h.f.root, store })).toMatchObject({ kind: "ready" });
    await endProjection({ checkout: h.f.root, store });
  };
  const observations = Array.from({ length: 9 }, (_, at) => `first ${String(at)}`);
  let record = await seed(h.f, recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: "andrew" })), inbox(observations));
  const reread = async (): Promise<void> => { record = success(await h.f.store.read({ reference: record.reference })); };
  /** another writer changes one entry, which leaves every copy taken before stale */
  const changeElsewhere = async (entry: number, observation: string): Promise<void> => {
    success(await h.f.store.write(update(h.f, record, record.content.replace(new RegExp(`(Entry ${String(entry)}\\*\\*[^]*?_Observation:_ ).*`, "u"), `$1${observation}`))));
    await reread();
  };
  for (let version = 2; version <= versions; version += 1) await changeElsewhere(0, `version ${String(version)}`);
  // the first projection seeded only the work item, so a new index lays the inbox too
  await rm(join(h.projected.location.stateDir, "index"));
  await refresh();
  const file = join(h.f.root, ".arc/user/andrew/INBOX.USER.md");
  /** save a file's text and let the next command take it in beside what others changed */
  const save = async (text: string, mine: string): Promise<number> => {
    await writeFile(file, text);
    const objects = await objectsRead(h, refresh);
    await reread();
    expect(record.content).toContain(mine);
    return objects;
  };

  const direct = record;
  await changeElsewhere(1, "changed elsewhere");
  const written = await objectsRead(h, async store => success(await store.write(update(h.f, direct, direct.content.replace("first 5", "written directly")))));
  await reread();
  const edited = await save((await readFile(file, "utf8")).replace("first 6", "edited on disk"), "edited on disk");
  await refresh();
  const held = await readFile(file, "utf8");
  for (const observation of ["changed while an editor was open", "changed again"]) { await changeElsewhere(2, observation); await refresh(); }
  const fromEditor = await save(held.replace("first 7", "saved by the editor"), "saved by the editor");
  const current = await readFile(file, "utf8");
  await changeElsewhere(3, "changed last");
  const captured = await save(current.replace("## Work Unit", "### `[ ]` **Captured by hand**\n\n- _Observation:_ no ID yet.\n\n## Work Unit"), "Captured by hand");
  for (const kept of ["written directly", "edited on disk", "saved by the editor", "changed elsewhere", "changed again", "changed last"]) {
    expect(record.content).toContain(kept);
  }

  await refresh();
  const conflicting = await readFile(file, "utf8");
  await changeElsewhere(4, "their wording");
  await writeFile(file, conflicting.replace("first 4", "my wording"));
  const conflicted = await objectsRead(h, refresh);
  expect(await readFile(file, "utf8")).toMatch(/<<<<<<<[^]*wording[^]*>>>>>>>/u);
  await changeElsewhere(8, "changed beside the conflict");
  const besideConflict = await objectsRead(h, refresh);
  expect(await readFile(file, "utf8")).toMatch(/<<<<<<<[^]*changed beside the conflict/u);
  return { written, edited, fromEditor, captured, conflicted, besideConflict };
}

it("reads as much of a long history as of a shorter one, for every kind of stale save", async () => {
  // both histories are longer than the first stretch a search reads
  const shorter = await staleSaves(12);
  expect(Math.min(...Object.values(shorter))).toBeGreaterThan(0);
  expect(await staleSaves(20)).toEqual(shorter);
}, 120_000);
