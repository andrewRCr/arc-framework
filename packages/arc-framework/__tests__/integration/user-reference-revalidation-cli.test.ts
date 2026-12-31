/** registered user-reference commands revalidate their acquired support, and name an inbox that a repair leaves filling up */
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { fillingIn, storedBytes } from "../helpers/filling-lists.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const boundary = vi.hoisted(() => ({
  wrap: undefined as ((store: Store) => Store) | undefined,
  afterLock: undefined as (() => Promise<void>) | undefined,
}));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => {
    const store = original.createStore(...args);
    return boundary.wrap?.(store) ?? store;
  } };
});
vi.mock("../../src/lib/advisory-lock.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/advisory-lock.js")>();
  return { ...original, acquireAdvisoryLock: async (...args: Parameters<typeof original.acquireAdvisoryLock>) => {
    const lock = await original.acquireAdvisoryLock(...args);
    try {
      if (args[0].endsWith(".notes.lock")) await boundary.afterLock?.();
      return lock;
    } catch (error) {
      await original.releaseAdvisoryLock(lock);
      throw error;
    }
  } };
});

const reconcile = ["user", "reconcile-references", "--json"];

async function reconcileFixture(prose = "") {
  const f = await readSessionFixture();
  const formerRef = f.reference("work-item/meta", "former");
  const former = await seed(f, formerRef, makeMetaFixture(formerRef.owner.name), { kind: "active" });
  const current = RecordReferenceSchema.parse({ ...former.reference, owner: { ...former.reference.owner, name: "current" } });
  success(await f.store.write({ ...update(f, former, former.content.replaceAll(former.reference.owner.name, "current")),
    reference: current, provenance: { verb: "rename", lifecycleAction: "transition" } }));
  const inbox = await seed(f, f.reference("personal/inbox"), "# Inbox\n\n## Work Unit\n\n### **One**\n\n"
    + `- _WU_Target:_ \`${former.reference.owner.name}\`\n- _Id:_ \`12345678\`\n${prose}`);
  const memory = await seed(f, f.reference("personal/working-memory"), "# Memory\n");
  const editSupport = async () => {
    success(await f.store.write(update(f, memory, "# Memory\n\nA concurrent edit.\n")));
    return f.settle();
  };
  const preview = await readSessionCli(f.root, reconcile);
  expect(preview.exitCode, preview.stderr).toBe(0);
  expect(JSON.parse(preview.stdout)).toMatchObject({ status: "pending", plan: { edits: [expect.any(Object)] } });
  return { f, inbox, editSupport };
}

it.each([true, false])("reports an unavailable plan when acquired support changes before the first check (apply=%s)", async apply => {
  const { f, inbox, editSupport } = await reconcileFixture();
  let edited: string | undefined;
  boundary.wrap = store => ({ ...store, read: async input => {
    const read = await store.read(input);
    if (input.reference.kind === "personal/working-memory" && read.status === "ok" && edited === undefined) {
      edited = await editSupport();
    }
    return read;
  } });
  const output = await readSessionCli(f.root, [...reconcile, ...(apply ? ["--apply"] : [])])
    .finally(() => { boundary.wrap = undefined; });
  expect(edited).toBeDefined();
  expect.soft(output.exitCode, output.stdout).toBe(1);
  expect(JSON.parse(output.stdout)).toMatchObject({
    status: "unavailable", plan: null, authority: { status: "unavailable" },
    refusal: { code: "version-conflict", condition: expect.stringContaining("changed after preparation") },
  });
  expect(await f.settle()).toBe(edited);
  expect(success(await f.store.read({ reference: inbox.reference }))).toEqual(inbox);
});

it("refuses an apply when acquired support changes as the notes lock is taken", async () => {
  const { f, inbox, editSupport } = await reconcileFixture();
  let edited: string | undefined;
  boundary.afterLock = async () => { edited = await editSupport(); };
  const output = await readSessionCli(f.root, [...reconcile, "--apply"])
    .finally(() => { boundary.afterLock = undefined; });
  expect(edited).toBeDefined();
  expect.soft(output.exitCode, output.stdout).toBe(1);
  expect(JSON.parse(output.stdout)).toMatchObject({
    status: "refused", authority: { status: "ready" },
    refusal: { code: "version-conflict", condition: expect.stringContaining("changed after preparation") },
  });
  expect(await f.settle()).toBe(edited);
  expect(success(await f.store.read({ reference: inbox.reference }))).toEqual(inbox);
});

it.each([["JSON", ["--json"]], ["text", []]] as const)("names the inbox in its %s when the repair leaves it over 80%% of its size cap", async (form, flags) => {
  const { f, inbox } = await reconcileFixture(`\n${"x".repeat(900_000)}\n`);
  const output = await readSessionCli(f.root, ["user", "reconcile-references", "--apply", ...flags]);
  expect(output.exitCode, output.stderr).toBe(0);
  const bytes = await storedBytes(f.store, inbox.reference);
  if (form === "text") {
    expect(output.stdout).toContain(`The list personal is 85% full: it holds ${bytes} of the 1048576 bytes`);
    return;
  }
  const result = JSON.parse(output.stdout);
  expect(result).toMatchObject({ status: "applied" });
  expect(fillingIn(result)).toEqual([{ list: "personal", bytes }]);
});
