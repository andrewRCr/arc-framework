/** sessions started through the registered CLI, each in a checkout of its own kind, beside the project's order */
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { SessionInitAgenda } from "../../src/commands/agenda/schema.js";
import type { MetaRenderOverrides } from "../../src/lib/active/meta-reader.js";
import { readDirection } from "../../src/lib/direction/read-direction.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { createCountingStore, type StoreReadObservation } from "../helpers/store/counting-store.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { seed } from "../helpers/store/suite-tools.js";

const binding = vi.hoisted(() => ({ wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    return binding.wrap?.(handle) ?? handle;
  } };
});

const DIRECTION = recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
const REF = "refs/arc/project/direction";
const DOCUMENT = `# Direction: the project's order

### A shared inbox

- _Work:_ \`named\`, \`waiting\`
- _Why here:_ Everyone can see what is worth doing.

## Ready by spring

### Settled commands

- _Work:_ \`underway\`, \`second\`

## No outcome

### Tidy the help

- _Work:_ \`named\`, \`first\`
`;
type Fixture = Awaited<ReturnType<typeof readSessionFixture>>;

async function seedUnit(f: Fixture, name: string, meta: MetaRenderOverrides, placement: Parameters<typeof seed>[3], branch?: string) {
  return seed(f, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })), makeMetaFixture(name, { owner: "test-user", ...meta }), placement,
    branch === undefined ? undefined : { branches: [{ repository: f.projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
}

/** a primary checkout with nothing in hand, and two linked ones, each on a unit of its own */
async function fixture() {
  const f = await readSessionFixture();
  await appendFile(join(f.root, ".arc/system/arc-config.yml"), "session.remote_sync: disabled\n");
  await f.exec("git", ["commit", "-am", "Keep sessions local"]);
  const enter = async (name: string): Promise<string> => {
    const branch = `feat/${name}`, path = join(f.root, ".arc-checkouts", name);
    await f.exec("git", ["worktree", "add", "-b", branch, path, "main"]);
    const unit = await seedUnit(f, name, {}, { kind: "active" }, branch);
    await seed(f, recordReferences["work-item/task-list"](unit.reference.owner), "# Tasks\n");
    await writeWorktreeMarker(path, { spawnedByArc: false, createdFor: boundWorkUnitSubject(unit), spawningIdentity: SlugSchema.parse("test-user"), createdAt: "2026-09-01T00:00:00Z" });
    return path;
  };
  return { ...f, enter, order: (content = DOCUMENT) => seed(f, DIRECTION, content) };
}

/** run a session's start and hold it to exit 0 */
async function run(cwd: string, args: readonly string[]): Promise<unknown> {
  const output = await readSessionCli(cwd, [...args, "--json"]);
  expect(output.exitCode, output.stderr).toBe(0);
  return JSON.parse(output.stdout);
}

/** compile a session's agenda and take what it says of the order, and the boundary it ends on */
async function agenda(cwd: string, ...signals: readonly string[]) {
  const { steps } = await run(cwd, ["agenda", "session-init", ...signals]) as SessionInitAgenda;
  return { said: steps.flatMap(step => step.type === "render" && step.surface.startsWith("direction") ? [step.text] : []), gate: steps.at(-1) };
}

/** start a session and list every query it makes of the store */
async function queries(cwd: string): Promise<readonly StoreReadObservation[]> {
  let made: ReturnType<typeof createCountingStore> | undefined;
  binding.wrap = handle => { made = createCountingStore(handle.store); return { ...handle, store: made.store }; };
  await run(cwd, ["status", "--session-init"]).finally(() => { binding.wrap = undefined; });
  if (made === undefined) throw new Error("The session opened no store");
  return made.observations();
}
const sorted = (made: readonly StoreReadObservation[]) => made.map(query => JSON.stringify(query)).sort();
const ofDirection = (made: readonly StoreReadObservation[]) => made.filter(query => JSON.stringify(query).includes("project-vector/"));

it("names the entry that a checkout's unit serves, or says that none does, and leaves the start as it was", async () => {
  const f = await fixture(), named = await f.enter("named"), unnamed = await f.enter("elsewhere");
  const before = [await agenda(named, "--next"), await agenda(unnamed, "--next")];
  expect(before.map(({ said }) => said)).toEqual([[], []]);
  await f.order();
  const served = await agenda(named, "--next"), unserved = await agenda(unnamed, "--next");
  expect(served.said).toEqual(["Direction · #1 of 3 · A shared inbox · Everyone can see what is worth doing. · 1 other entry names it."]);
  expect(unserved.said).toEqual(["Direction · `elsewhere` is in no entry of the project's order."]);
  expect([served.gate, unserved.gate]).toEqual(before.map(({ gate }) => gate));
});

it("gives the repair of a document that cannot be read, and starts all the same", async () => {
  const f = await fixture(), named = await f.enter("named"), { gate } = await agenda(named, "--next");
  await f.order();
  const { stdout: metadata } = await f.exec("git", ["show", `${REF}:metadata-direction.json`]);
  await plantRef(f.root, REF, [{ path: "metadata-direction.json", content: metadata }, { path: "DIRECTION.PROJECT.md", content: DOCUMENT.replace("`named`, `waiting`", "named") }]);
  const read = await readDirection(f.store, { document: "project" });
  if (read.kind !== "unreadable") throw new Error("Expected an unreadable document");
  const damaged = await agenda(named, "--next");
  expect(damaged.said).toEqual([`Direction · ${read.reason} ${read.remedy.text}`]);
  expect(damaged.gate).toEqual(gate);
});

it("reads the document once at a start on a unit, and nothing more whether or not there is one", async () => {
  const f = await fixture(), named = await f.enter("named"), without = await queries(named);
  expect(ofDirection(without)).toEqual([{ operation: "read", input: { reference: DIRECTION } }]);
  await f.order();
  expect(sorted(await queries(named))).toEqual(sorted(without));
});
