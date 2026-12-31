/** sessions started through the registered CLI, each in a checkout of its own kind, beside the project's order and a person's own */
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
import { createCountingStore } from "../helpers/store/counting-store.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { seed } from "../helpers/store/suite-tools.js";

const binding = vi.hoisted(() => ({ wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined, orderless: false }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    return binding.wrap?.(handle) ?? handle;
  } };
});
vi.mock("../../src/commands/status/run.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/commands/status/run.js")>();
  return { ...original, runSessionInitStatus: (options: Parameters<typeof original.runSessionInitStatus>[0]) => {
    const { direction, ...others } = options.probes;
    return original.runSessionInitStatus({ ...options, probes: binding.orderless || direction === undefined ? others : { ...others, direction } });
  } };
});

const DIRECTION = recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
const OWN = recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
const REF = "refs/arc/project/direction", OWN_REF = "refs/arc/user/test-user/direction";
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
/** what one person means to do, in an order of their own */
const MINE = `# Direction: my order

### Learn the store

- _Work:_ \`elsewhere\`

### Finish what I began

- _Work:_ \`named\`, \`first\`
- _Why here:_ It is half done.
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
  return { ...f, enter, order: (content = DOCUMENT) => seed(f, DIRECTION, content), own: (content = MINE) => seed(f, OWN, content) };
}

/** change one stored file under the checks that a write meets, as damage or another build may */
async function damage(f: Fixture, ref: string, path: string, change: (content: string) => string): Promise<void> {
  const paths = (await f.exec("git", ["ls-tree", "-r", "--name-only", ref])).stdout.trim().split("\n");
  const entries = await Promise.all(paths.map(async name => ({ path: name, content: (await f.exec("git", ["show", `${ref}:${name}`])).stdout })));
  if (!entries.some(entry => entry.path === path && change(entry.content) !== entry.content)) throw new Error(`Nothing to change in ${path}`);
  await plantRef(f.root, ref, entries.map(entry => entry.path === path ? { path, content: change(entry.content) } : entry));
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

/** start a session and list every query it makes of the store, with the order's probe or as if there were none */
async function queries(cwd: string, orderless = false): Promise<readonly string[]> {
  const made: ReturnType<typeof createCountingStore>[] = [];
  binding.wrap = handle => { const counted = createCountingStore(handle.store); made.push(counted); return { ...handle, store: counted.store }; };
  binding.orderless = orderless;
  await run(cwd, ["status", "--session-init"]).finally(() => { binding.wrap = undefined; binding.orderless = false; });
  return made.flatMap(counted => counted.observations()).map(query => JSON.stringify(query)).sort();
}
/** hold a start to one read of each document, the project's and the person's own, whether or not anyone has written it */
async function expectOneReadEach(f: Awaited<ReturnType<typeof fixture>>, cwd: string): Promise<void> {
  const others = await queries(cwd, true), expected = [...others, ...[DIRECTION, OWN].map(reference => JSON.stringify({ operation: "read", input: { reference } }))].sort();
  expect(others.length).toBeGreaterThan(0);
  expect(await queries(cwd)).toEqual(expected);
  await f.order();
  expect(await queries(cwd)).toEqual(expected);
  await f.own();
  expect(await queries(cwd)).toEqual(expected);
}
const planned = (f: Fixture, name: string, dependsOn: readonly string[] = []) =>
  seedUnit(f, name, { state: "Planning", currentWorkflow: null, dependsOn: [...dependsOn] }, { kind: "backlog", commitment: "planned" });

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
  await damage(f, REF, "DIRECTION.PROJECT.md", content => content.replace("`named`, `waiting`", "named"));
  const read = await readDirection(f.store, { document: "project" });
  if (read.kind !== "unreadable") throw new Error("Expected an unreadable document");
  const damaged = await agenda(named, "--next");
  expect(damaged.said).toEqual([`Direction · ${read.reason} ${read.remedy.text}`]);
  expect(damaged.gate).toEqual(gate);
});

it("gives the entry of a person's own order a line before the project's, with or without a project document", async () => {
  const f = await fixture(), named = await f.enter("named"), unnamed = await f.enter("another"), { gate } = await agenda(named, "--next");
  await f.own();
  const mine = "Your direction · #2 of 2 · Finish what I began · It is half done.";
  expect(await agenda(named, "--next")).toEqual({ said: [mine], gate });
  expect((await agenda(unnamed, "--next")).said).toEqual([]);
  await f.order();
  expect(await agenda(named, "--next")).toEqual({ gate,
    said: [`${mine}\nDirection · #1 of 3 · A shared inbox · Everyone can see what is worth doing. · 1 other entry names it.`] });
  expect((await agenda(unnamed, "--next")).said).toEqual(["Direction · `another` is in no entry of the project's order."]);
  // what one of them cannot say leaves the other's line as it was
  await damage(f, OWN_REF, "DIRECTION.USER.md.test-user", content => content.replace("`named`, `first`", "named"));
  expect((await agenda(named, "--next")).said).toEqual([expect.stringMatching(/^Your direction · [^\n]+\nDirection · #1 of 3 · A shared inbox · /u)]);
});

it("reads each document once at a start on a unit, and nothing more whether or not there is one", async () => {
  const f = await fixture();
  await expectOneReadEach(f, await f.enter("named"));
});

it("lists what the order puts first in the primary checkout, with no unit active anywhere, and nowhere else", async () => {
  const f = await fixture(), before = await agenda(f.root);
  for (const name of ["first", "second", "waiting"]) await planned(f, name, name === "waiting" ? ["first"] : []);
  await f.order();
  const between = await agenda(f.root);
  expect(between.said).toEqual(["**First in the order, not started:**\n- `second` · #2 · Settled commands\n- `first` · #3 · Tidy the help"]);
  expect(between.gate).toEqual(before.gate);
  await f.own();
  const both = await agenda(f.root);
  expect(both.said).toEqual(["**First in the order, not started:**\n- `first` · #2 in your direction · Finish what I began · It is half done.\n- `second` · #2 · Settled commands"]);
  expect(both.gate).toEqual(before.gate);
  const linked = join(f.root, ".arc-checkouts", "free");
  await f.exec("git", ["worktree", "add", "--detach", linked, "main"]);
  expect((await agenda(linked)).said).toEqual([]);
  expect((await agenda(f.root, "--start", "waiting")).said).toEqual([]);
  await planned(f, "extra");
  expect((await agenda(f.root, "--start", "extra")).said)
    .toEqual(["Direction · `extra` is in no entry of the project's order, and `arc route --to project-direction` adds one."]);
});

it("leaves the list out, and still says what is wrong with the document, when a unit's record cannot be read", async () => {
  const f = await fixture();
  await planned(f, "first");
  await f.order();
  expect((await agenda(f.root)).said).toHaveLength(1);
  const { uid } = boundWorkUnitSubject(await planned(f, "second"));
  await damage(f, `refs/arc/work/${uid}`, "meta-second.md", content => content.replace("`Planning`", "`Lost`"));
  expect((await agenda(f.root)).said).toEqual([]);
  await damage(f, REF, "DIRECTION.PROJECT.md", content => content.replace("`named`, `waiting`", "named"));
  expect((await agenda(f.root)).said).toEqual([expect.stringMatching(/^Direction · /u)]);
});

it("reads each document once at a start with nothing in hand, and lists the units no second time", async () => {
  const f = await fixture();
  await planned(f, "first");
  await expectOneReadEach(f, f.root);
});
