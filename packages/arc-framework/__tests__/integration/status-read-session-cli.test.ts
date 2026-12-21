/** the measured status commands share a store capture through their registered CLI actions */
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { renderStampedFile } from "../../src/lib/store/projection/stamp.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { StoreHandle } from "../../src/lib/store/create.js";

const binding = vi.hoisted(() => ({ live: false, wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return {
    ...original,
    createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
      const handle = original.createStoreHandle(...args);
      if (binding.live) return { ...handle, store: original.createStore(...args) };
      return binding.wrap?.(handle) ?? handle;
    },
  };
});

const modes = [[], ["--project"]] as const;

async function fixture() {
  const f = await readSessionFixture();
  const meta = await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { owner: "test-user", state: "Active" }));
  await writeWorktreeMarker(f.root, { spawnedByArc: false, spawningIdentity: "test-user",
    createdAt: new Date(0).toISOString(), createdFor: boundWorkUnitSubject(meta) });
  return { ...f, meta };
}

it.each(modes.map(mode => ({ mode })))("prints the live output for status $mode with or without a fetch", async ({ mode }) => {
  const f = await fixture();
  for (const fetch of [[], ["--fetch"]]) {
    for (const format of [[], ["--json"]]) {
      const args = ["status", ...mode, ...fetch, ...format];
      binding.live = true;
      const live = await readSessionCli(f.root, args).finally(() => { binding.live = false; });
      expect(live.exitCode, live.stderr).toBe(0);
      expect(live.stdout).toContain("work-item-one");
      expect.soft(await readSessionCli(f.root, args), args.join(" ")).toEqual(live);
    }
  }
});

it.each(modes.map(mode => ({ mode })))("lists the store tips once for status $mode", async ({ mode }) => {
  const f = await fixture();
  const traceFile = join(f.root, "status-trace.json");
  const output = await readSessionCli(f.root, ["status", ...mode, "--json"], { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(output.stdout).toContain("work-item-one");
  expect(tipListings(await readGitTrace(traceFile))).toHaveLength(1);
});

it.each(modes.map(mode => ({ mode })))("refuses status $mode when a probe consumes the move and the layout returns", async ({ mode }) => {
  const f = await fixture();
  let detected: string | undefined;
  binding.wrap = handle => {
    let resumeList: (() => void) | undefined;
    const moveDone = new Promise<void>(resolve => { resumeList = resolve; });
    const moveDuringProbe = async () => {
      success(await handle.store.read({ reference: f.meta.reference }));
      const directory = await moveReadStore(f.root, f.exec, "default");
      try {
        const result = await handle.store.version();
        if (result.status === "refused") detected = result.refusal.code;
      } finally {
        await rename(directory, `${directory}-returned`);
      }
    };
    const list = async (input: Parameters<typeof handle.store.list>[0]) => {
      if (mode.length === 0) await moveDone;
      else if (detected === undefined) await moveDuringProbe();
      return handle.store.list(input);
    };
    const store = { ...handle.store, list, version: mode.length > 0 ? handle.store.version : async () => {
      try { await moveDuringProbe(); } finally { resumeList?.(); }
      throw new Error("Projection view is unavailable.");
    } };
    return { ...handle, store };
  };
  const args = ["status", ...mode, "--json"];
  const output = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect.soft(output.exitCode).toBe(1);
  expect.soft(detected).toBe("store-moved");
  expect(JSON.parse(output.stdout)).toEqual({ status: "refused", refusal: {
    code: "store-moved", class: "recoverable", store: expect.any(String),
    condition: expect.stringContaining("location moved"), remedy: { text: "Run the command again." },
  } });
  const rerun = await readSessionCli(f.root, args);
  expect(rerun.exitCode, rerun.stderr).toBe(0);
  expect(rerun.stdout).toContain("work-item-one");
});

it.each(["JSON", "text"])("keeps the project fetch warning on a store-moved refusal in %s", async format => {
  const f = await fixture();
  const missingRemote = join(f.root, ".git", "missing-state-remote");
  await f.exec("git", ["remote", "set-url", "origin", missingRemote]);
  binding.wrap = handle => ({ ...handle, close: async () => {
    await moveReadStore(f.root, f.exec, "default");
    return handle.close();
  } });
  const args = ["status", "--project", "--fetch", ...(format === "JSON" ? ["--json"] : [])];
  const output = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect(output.exitCode, output.stderr).toBe(1);
  expect(output.stderr).toContain("Error [store-moved]");
  if (format === "JSON") {
    expect(JSON.parse(output.stdout)).toMatchObject({ status: "refused", warnings: [expect.stringContaining("missing-state-remote")] });
  } else {
    expect(output.stderr).toMatch(/^warning: .*missing-state-remote/mu);
  }
});

it("prints the status snapshot before the end hook takes in a late edit", async () => {
  const f = await fixture();
  const record = await seed(f, f.reference("personal/document"), "Opening\nOriginal text\nClosing\nMore text\n");
  const path = ".arc/user/test-user/scratch/one.md";
  const projection = await seedProjection({ checkout: f.root, store: f.store, identity: SlugSchema.parse("test-user"),
    files: [{ path, reference: record.reference }] });
  const refreshed = "Opening\nOriginal text\nClosing\nMore text\nRemote addition\n";
  success(await f.store.write(update(f, record, refreshed)));

  const traceFile = join(f.root, "status-end.json");
  const late = "Opening\nLate editor save\nClosing\nMore text\n";
  let copy: string | undefined;
  const output = await readSessionCli(f.root, ["status", "--json"], { traceFile, project: true, beforeAction: async () => {
    const disk = await readProjectionIndex(projection.location, false, { groups: "all" });
    if (disk.kind !== "index") throw new Error("The start hook left no projection index.");
    const entry = disk.index.entries[path], original = projection.index.entries[path];
    if (entry?.kind !== "record" || original?.kind !== "record" || entry.copies[0] === undefined) {
      throw new Error("The start hook did not move the original file aside.");
    }
    copy = entry.copies[0].name;
    // the edit reaches the copy before status reads it, since status lists only a copy that may hold one
    await writeFile(join(f.root, copy), renderStampedFile({ content: late, stamp: original.base.blob }));
  }, beforeEnd: async () => {
    const events = await readGitTrace(traceFile);
    const readers = events.filter(({ event, argv }) => event === "start" && argv?.includes("cat-file") && argv.includes("--batch"));
    expect.soft(readers).toHaveLength(1);
    expect.soft(events.some(({ event, sid }) => event === "exit" && sid === readers[0]?.sid)).toBe(true);
  } });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ projection: { ok: true, value: { copies: [{ path, copy }] } } });
  expect(success(await f.store.read({ reference: record.reference })).content, output.stderr).toBe("Opening\nLate editor save\nClosing\nMore text\nRemote addition\n");
});
