/** each checkout lays the project's direction document by its own commands, whatever changed it, and by no other's */
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore } from "../../../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../../../src/lib/store/default-ports.js";
import { projectIdentityRecord } from "../../../../src/lib/store/project-identity.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { endProjection, startProjection, type ProjectionCommandInput } from "../../../../src/lib/store/projection/engine.js";
import { commitProjectionIndex, readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { withProjectionEntry } from "../../../../src/lib/store/projection/index-memory.js";
import { withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { locateProjection } from "../../../../src/lib/store/projection/location.js";
import { beginProjectionCommand, projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { bindSpawnMaterialization, materializeSpawnedProjection } from "../../../../src/lib/store/projection/spawn-materialization.js";
import { restoreSyncProjection } from "../../../../src/lib/store/projection/sync-materialization.js";
import { makeGitExec } from "../../../helpers/integration.js";
import { configureEngineCheckout } from "../../../helpers/store/projection/engine-fixture.js";
import { refSyncFixture } from "../../../helpers/store/ref-sync.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

const REF = "refs/arc/project/direction", FILE = ".arc/backlog/DIRECTION.PROJECT.md", INBOX = ".arc/backlog/INBOX.PROJECT.md";
const project = OwnerIdentitySchema.parse({ type: "project", name: "project" });
const direction = recordReferences["project-vector/direction"](project), inbox = recordReferences["project-inbox/inbox"](project);
const listing = (word: string) => `## Ready by spring\n\n- _Id:_ \`aaaaaaaa\`\n\n### ${word}\n\n- _Work:_ \`shared-inbox\`\n- _Id:_ \`bbbbbbbb\`\n`;
const concern = (word: string) => `## Inbox\n\n### **${word}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`12345678\`\n\nProse\n`;
/** an edit that a save refuses, since a name of work needs its backticks */
const refusedEdit = (text: string) => text.replace("`shared-inbox`", "shared-inbox");

afterEach(() => { vi.unstubAllEnvs(); beginProjectionCommand(); });

/** store a record as it should now read, over whatever version stands */
async function put(store: Store, reference: RecordReference, content: string): Promise<void> {
  const held = await store.read({ reference });
  success(await store.write({ action: "put", reference: held.status === "ok" ? held.result.reference : reference, content,
    expected: held.status === "ok" ? held.result.version : null, provenance: testProvenance }));
}

type Action = (store: Store, checkout: string) => Promise<void>;

/** run one command in a checkout: its start, what it does, and its end */
async function command(checkout: string, action?: Action, options: Partial<ProjectionCommandInput> = {}) {
  const input = { store: createStore(createDefaultStorePorts({ checkoutRoot: checkout, exec: makeGitExec(checkout) })), checkout, ...options };
  const started = await startProjection(input);
  expect(started).toMatchObject({ kind: "ready" });
  bindSpawnMaterialization(input);
  await action?.(input.store, checkout);
  await endProjection(input);
  return { started, diagnostics: projectionProcessState().diagnostics.map(({ path, mark }) => ({ path, reason: mark.reason })) };
}

type Clones = Awaited<ReturnType<typeof refSyncFixture>>;

async function fixture() {
  const h = await refSyncFixture();
  for (const clone of [h.cloneA, h.cloneB]) await configureEngineCheckout(clone);
  // Without the project's own identity the store refuses every edit of a document the project owns.
  const identity = projectIdentityRecord(randomUUID());
  await put(h.a.store, identity.reference, identity.content);
  return h;
}

/** the Git processes of a command's start, as the arguments of each */
async function startProcesses(checkout: string): Promise<string[]> {
  const trace = join(checkout, "..", "start-trace.jsonl");
  await writeFile(trace, "");
  const store = createStore(createDefaultStorePorts({ checkoutRoot: checkout, exec: makeGitExec(checkout) }));
  vi.stubEnv("GIT_TRACE2_EVENT", trace);
  try { expect(await startProjection({ store, checkout })).toMatchObject({ kind: "ready", applied: "none" }); }
  finally { vi.unstubAllEnvs(); }
  await endProjection({ store, checkout });
  const events = (await readFile(trace, "utf8")).trim().split("\n").map(line => JSON.parse(line) as { event: string; argv?: string[] });
  return events.filter(({ event }) => event === "start").map(({ argv }) => argv?.join(" ") ?? "").sort();
}

/** a clone's further worktree, created and first laid by a command in the clone as ARC does it */
async function worktree(clone: string): Promise<string> {
  const checkout = join(clone, "linked");
  await command(clone, async () => {
    await makeGitExec(clone)("git", ["worktree", "add", "--detach", checkout]);
    await configureEngineCheckout(checkout);
    await materializeSpawnedProjection(checkout);
  });
  return checkout;
}

const tip = async (checkout: string) => (await makeGitExec(checkout)("git", ["for-each-ref", "--format=%(objectname)", REF])).stdout.trim();
const locate = (checkout: string) => locateProjection(checkout, createDefaultStorePorts({ checkoutRoot: checkout, exec: makeGitExec(checkout) }));
const recordPath = async (checkout: string) => join((await locate(checkout)).stateDir, "direction");
const text = async (checkout: string, path = FILE) => readFile(join(checkout, path), "utf8").catch(() => null);
const laid = async (checkout: string) => JSON.parse(await readFile(await recordPath(checkout), "utf8").catch(() => "null")) as { tips: Record<string, string> } | null;
const edit = async (checkout: string, change: (text: string) => string) => { await writeFile(join(checkout, FILE), change(await text(checkout) ?? "")); };
async function entry(checkout: string) {
  const disk = await readProjectionIndex(await locate(checkout), true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Expected a usable index");
  return disk.index.entries[FILE];
}

/** the file reads as the store does, and the checkout knows that it does */
async function expectRight(checkout: string, word: string): Promise<void> {
  expect(await text(checkout)).toContain(`### ${word}\n`);
  expect(await laid(checkout)).toEqual({ format: 1, tips: { "project-vector/direction": await tip(checkout) } });
  expect(await entry(checkout)).toMatchObject({ kind: "record", pending: false, refused: null, copies: [] });
}

/**
 * everything about the document that a checkout holds, to compare before and after a command. it leaves out the index's
 * own look at the file, which any write of the index takes again where the file is as new as the index.
 */
async function held(checkout: string) {
  const { mtimeNs, ino } = await stat(join(checkout, FILE), { bigint: true });
  return { text: await text(checkout), record: await laid(checkout), entry: { ...await entry(checkout), stat: null }, mtimeNs, ino };
}

describe("a checkout's own command", () => {
  it("lays the document in a checkout with no projection yet", async () => {
    const h = await fixture();
    await put(h.a.store, direction, listing("First"));
    await command(h.cloneA);
    await expectRight(h.cloneA, "First");
  });

  it("lays the file of a document whose first item it writes", async () => {
    const h = await fixture();
    await command(h.cloneA);
    expect([await text(h.cloneA), await laid(h.cloneA)]).toEqual([null, null]);
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await expectRight(h.cloneA, "First");
  });

  it("lays its own change to the document, which leaves the state token as it was", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    const before = success(await h.a.store.version());
    await command(h.cloneA, store => put(store, direction, listing("Second")));
    expect(success(await h.a.store.version())).toBe(before);
    await expectRight(h.cloneA, "Second");
  });

  it("lays a change that another checkout made, at its start", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await put(h.a.store, direction, listing("Second"));
    expect(await text(h.cloneA)).toContain("### First\n");
    await command(h.cloneA);
    await expectRight(h.cloneA, "Second");
  });

  it("lays the document when a sync brings a change to nothing else", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    success(await h.a.store.push());
    success(await h.b.store.pull());
    await put(h.b.store, direction, listing("Second"));
    success(await h.b.store.push());
    const before = success(await h.a.store.version());
    await command(h.cloneA, async (store, checkout) => {
      await restoreSyncProjection(store, checkout, {});
      success(await store.pull());
      expect(await text(h.cloneA)).toContain("### Second\n");
    });
    expect(success(await h.a.store.version())).toBe(before);
    await expectRight(h.cloneA, "Second");
  });

  it("puts back a deleted file before a sync, as it does any other", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await command(h.cloneA, async (store, checkout) => {
      await rm(join(checkout, FILE));
      await restoreSyncProjection(store, checkout, {});
      expect(await text(h.cloneA)).toContain("### First\n");
    });
    await expectRight(h.cloneA, "First");
  });

  it("lays the document when it rebuilds the whole projection, over an index or none", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await put(h.a.store, direction, listing("Second"));
    await command(h.cloneA, undefined, { rebuildProjection: true });
    await expectRight(h.cloneA, "Second");
    await put(h.a.store, direction, listing("Third"));
    await rm(join((await locate(h.cloneA)).stateDir, "index"));
    await command(h.cloneA);
    await expectRight(h.cloneA, "Third");
  });

  it("lays the same document again after a crash between the index and its record, and changes nothing", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    const record = await recordPath(h.cloneA), before = await readFile(record);
    await put(h.a.store, direction, listing("Second"));
    await command(h.cloneA);
    const right = await held(h.cloneA);
    await writeFile(record, before);
    await command(h.cloneA);
    expect(await held(h.cloneA)).toEqual(right);
  });

  it.each([["missing", async (path: string) => { await rm(path); }], ["unreadable", async (path: string) => { await writeFile(path, "{\"format\":2}"); }]] as const)(
    "lays the document again when its record is %s", async (_state, spoil) => {
      const h = await fixture();
      await command(h.cloneA, store => put(store, direction, listing("First")));
      const right = await held(h.cloneA);
      await spoil(await recordPath(h.cloneA));
      await command(h.cloneA);
      expect(await held(h.cloneA)).toEqual(right);
    });

  it("lays the document again when its index lost the entry, as one an older build rebuilt has", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    const location = await locate(h.cloneA);
    await withProjectionLock(location, async session => {
      const disk = await readProjectionIndex(location, true, { groups: "all" });
      if (disk.kind !== "index") throw new Error("Expected a usable index");
      await commitProjectionIndex({ location, checkout: h.cloneA, index: withProjectionEntry(disk.index, FILE, undefined), checkpoint: session.step });
    });
    await rm(join(h.cloneA, FILE));
    await command(h.cloneA);
    await expectRight(h.cloneA, "First");
  });

  it("removes the file of a document whose ref is gone", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await h.a.git(["update-ref", "-d", REF]);
    await command(h.cloneA);
    expect([await text(h.cloneA), await entry(h.cloneA)]).toEqual([null, undefined]);
    // The entry outlives the pass until the command ends, so the next command is the first to find both gone.
    await command(h.cloneA);
    expect(await laid(h.cloneA)).toEqual({ format: 1, tips: {} });
  });

  it("keeps the document through a change of what the checkout shows", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await makeGitExec(h.cloneA)("git", ["config", "arc.inflightView", "all"]);
    const before = await held(h.cloneA), { started } = await command(h.cloneA);
    expect(await held(h.cloneA)).toEqual(before);
    expect(started).toMatchObject({ applied: "reprojected" });
  });

  it("starts the same Git processes with a document that has not moved as with none", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    await command(h.cloneA);
    const without = await startProcesses(h.cloneA);
    expect(without.filter(argv => argv.includes("for-each-ref"))).toHaveLength(1);
    await command(h.cloneA, store => put(store, direction, listing("First")));
    await command(h.cloneA);
    expect(await startProcesses(h.cloneA)).toEqual(without);
    await expectRight(h.cloneA, "First");
  });

  it("writes no record of documents in a project that has none", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    expect(await readdir((await locate(h.cloneA)).stateDir)).not.toContain("direction");
  });
});

/** what may move the document under a file that holds words the store does not */
const moves = {
  "another checkout changes it": { before: h => put(h.a.store, direction, listing("Second")) },
  "its own command writes it": { during: (_h, store) => put(store, direction, listing("Second")) },
  "a sync brings a change": {
    before: async h => {
      success(await h.a.store.push());
      success(await h.b.store.pull());
      await put(h.b.store, direction, listing("Second"));
      success(await h.b.store.push());
    },
    during: async (_h, store, checkout) => { await restoreSyncProjection(store, checkout, {}); success(await store.pull()); },
  },
  "its ref goes before the command": { before: async h => { await h.a.git(["update-ref", "-d", REF]); } },
  "its ref goes while the command runs": { during: async (h, store) => {
    await h.a.git(["update-ref", "-d", REF]);
    await put(store, inbox, concern("Concern"));
  } },
  "it changes and everything is laid again": { before: h => put(h.a.store, direction, listing("Second")), options: { rebuildProjection: true } },
  "it changes along with what the checkout shows": { before: async h => {
    await put(h.a.store, direction, listing("Second"));
    await makeGitExec(h.cloneA)("git", ["config", "arc.inflightView", "all"]);
  } },
  "it changes and the index is lost": { before: async h => {
    await put(h.a.store, direction, listing("Second"));
    await rm(join((await locate(h.cloneA)).stateDir, "index"));
  } },
} satisfies Record<string, { before?: (h: Clones) => Promise<void>; during?: (h: Clones, store: Store, checkout: string) => Promise<void>;
  options?: Partial<ProjectionCommandInput> }>;
type Move = keyof typeof moves;
const withDuring = (Object.keys(moves) as Move[]).filter(move => "during" in moves[move]);

describe("words in the file that are not stored", () => {
  /**
   * run the command that meets the move, with the edit made before its start or once it has started. the file must hold
   * the edit while the command still runs. at its end a replaced file is put back, which would hide that it was gone.
   */
  async function meet(h: Clones, how: Move, when: "before" | "during", change: (text: string) => string) {
    const move: { before?: (h: Clones) => Promise<void>; during?: (h: Clones, store: Store, checkout: string) => Promise<void>;
      options?: Partial<ProjectionCommandInput> } = moves[how];
    await move.before?.(h);
    const edited = change(await text(h.cloneA) ?? "");
    if (when === "before") await edit(h.cloneA, change);
    return command(h.cloneA, async (store, checkout) => {
      if (when === "during") await edit(h.cloneA, change);
      else expect(await text(h.cloneA), "the file once the command has started").toBe(edited);
      await move.during?.(h, store, checkout);
      expect(await text(h.cloneA), "the file once the command has done its work").toBe(edited);
    }, move.options);
  }

  it.each([...(Object.keys(moves) as Move[]).map(how => [how, "before"] as const), ...withDuring.map(how => [how, "during"] as const)])(
    "are kept when %s, with the edit made %s the command", async (how, when) => {
      const h = await fixture();
      await command(h.cloneA, store => put(store, direction, listing("First")));
      const shown = await text(h.cloneA) ?? "", edited = refusedEdit(shown);
      const { diagnostics } = await meet(h, how, when, refusedEdit);
      expect(await text(h.cloneA)).toBe(edited);
      expect(diagnostics.map(({ path }) => path)).toContain(FILE);
      const stored = await h.a.store.read({ reference: direction });
      if (how.startsWith("its ref goes")) expect(stored).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
      else expect(success(stored).content).toContain("### Second\n");
      await command(h.cloneA);
      expect(await text(h.cloneA)).toBe(edited);
      // Once nothing in the file is unsaved, the checkout catches up.
      if (how === "it changes and the index is lost") await rm(join(h.cloneA, FILE));
      else await edit(h.cloneA, () => shown);
      await command(h.cloneA);
      await command(h.cloneA);
      if (how.startsWith("its ref goes")) expect([await text(h.cloneA), await entry(h.cloneA)]).toEqual([null, undefined]);
      else await expectRight(h.cloneA, "Second");
    });

  it.each(["its ref goes before the command", "its ref goes while the command runs"] as const)(
    "are kept when %s, though a save would take them", async how => {
      const h = await fixture();
      await command(h.cloneA, store => put(store, direction, listing("First")));
      const saved = async () => { const read = await h.a.store.read({ reference: direction }); return read.status === "ok" ? read.result.content : null; };
      await edit(h.cloneA, shown => `${shown}\n### Saved\n`);
      await command(h.cloneA);
      expect(await saved(), "a save takes an entry added this way").toContain("### Saved\n");
      const add = (shown: string) => `${shown}\n### Mine\n`, edited = add(await text(h.cloneA) ?? "");
      await meet(h, how, how === "its ref goes before the command" ? "before" : "during", add);
      await command(h.cloneA);
      expect([await text(h.cloneA), await saved()]).toEqual([edited, null]);
    });

  it.each(["with an index", "with no index yet", "while the command that writes the first item runs"] as const)(
    "are kept in a file written by hand where a document then arrives, %s", async when => {
      const h = await fixture(), written = "## Mine alone\n";
      const write = () => writeFile(join(h.cloneA, FILE), written);
      if (when !== "with no index yet") await command(h.cloneA, store => put(store, inbox, concern("Concern")));
      else await mkdir(join(h.cloneA, ".arc/backlog"), { recursive: true });
      const { diagnostics } = await (when === "while the command that writes the first item runs"
        ? command(h.cloneA, async store => {
          await write();
          await put(store, direction, listing("First"));
          expect(await text(h.cloneA), "the file once the command has done its work").toBe(written);
        })
        : (async () => { await write(); await put(h.a.store, direction, listing("First")); return command(h.cloneA); })());
      expect(await text(h.cloneA)).toContain("## Mine alone\n");
      expect(diagnostics).not.toEqual([]);
      expect(success(await h.a.store.read({ reference: direction })).content).toContain("### First\n");
      // The file is on record as one the store has not taken in, and no laid document stands in the index over it.
      if (when === "with an index") expect(await entry(h.cloneA)).toMatchObject({ kind: "ownerless", refused: { reason: expect.any(String) } });
      if (when === "with no index yet") expect(await entry(h.cloneA)).toMatchObject({ withheld: true, refused: { reason: expect.any(String) } });
      await command(h.cloneA);
      expect(await text(h.cloneA)).toContain("## Mine alone\n");
      await command(h.cloneA, undefined, { rebuildProjection: true });
      expect(await text(h.cloneA)).toContain("## Mine alone\n");
      if (when === "with an index") expect(await laid(h.cloneA), "what the checkout says it laid").toBeNull();
    });
});

describe("another checkout's command", () => {
  async function pair() {
    const h = await fixture();
    await command(h.cloneA, async store => { await put(store, inbox, concern("Concern")); await put(store, direction, listing("First")); });
    const linked = await worktree(h.cloneA);
    await command(linked);
    await expectRight(linked, "First");
    return { h, linked };
  }

  it.each(["settled", "waiting on an edit since undone"] as const)("lays every other file and leaves a document that is %s, with the record of it", async state => {
    const { h, linked } = await pair();
    if (state !== "settled") {
      const shown = await text(linked);
      await edit(linked, refusedEdit);
      await put(h.a.store, direction, listing("Meanwhile"));
      await command(linked);
      expect(await entry(linked)).toMatchObject({ pending: true });
      await edit(linked, () => shown ?? "");
    }
    const before = await held(linked);
    await command(h.cloneA, async store => { await put(store, direction, listing("Second")); await put(store, inbox, concern("Another concern")); });
    expect(await text(linked, INBOX)).toContain("Another concern");
    expect(await held(linked)).toEqual(before);
    await expectRight(h.cloneA, "Second");
    await command(linked);
    await expectRight(linked, "Second");
  });

  it("gives no file to a checkout that has none of the document yet, which its own next command does", async () => {
    const h = await fixture();
    await command(h.cloneA, store => put(store, inbox, concern("Concern")));
    const linked = await worktree(h.cloneA);
    await command(linked);
    await command(h.cloneA, async store => { await put(store, direction, listing("First")); await put(store, inbox, concern("Another concern")); });
    expect(await text(linked, INBOX)).toContain("Another concern");
    expect([await text(linked), await entry(linked), await laid(linked)]).toEqual([null, undefined, null]);
    await command(linked);
    await expectRight(linked, "First");
  });

  it("leaves the document out of the first lay of a worktree it creates, which its own next command lays", async () => {
    const h = await fixture();
    await command(h.cloneA, async store => { await put(store, inbox, concern("Concern")); await put(store, direction, listing("First")); });
    const linked = await worktree(h.cloneA);
    expect(await text(linked, INBOX)).toContain("Concern");
    expect([await text(linked), await entry(linked), await laid(linked)]).toEqual([null, undefined, null]);
    await command(linked);
    await expectRight(linked, "First");
  });

  it("leaves the document in a worktree it lays again, whether that one's index can be read or not", async () => {
    const { h, linked } = await pair();
    await put(h.a.store, direction, listing("Second"));
    await put(h.a.store, inbox, concern("Another concern"));
    const before = await held(linked), again = () => command(h.cloneA, () => materializeSpawnedProjection(linked));
    await again();
    expect(await text(linked, INBOX)).toContain("Another concern");
    expect(await held(linked)).toEqual(before);
    await rm(join((await locate(linked)).stateDir, "index"));
    await again();
    expect([await text(linked), await laid(linked), await entry(linked)]).toEqual([before.text, before.record, undefined]);
  });
});
