/** A registered locus read over claimed worktrees and a real ref store. */
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { success } from "../helpers/store/suite-tools.js";

import { claimedCheckout, prepareIntegration, removeLocalHistory } from "../helpers/store/session-review-fixture.js";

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

it("prints the same roster and entering frame as the live store for claimed siblings", async () => {
  const f = await readSessionFixture();
  const entering = await claimedCheckout(f, "entering"), sibling = await claimedCheckout(f, "sibling");
  for (const format of [[], ["--json"]]) {
    const args = ["locus", ...format];
    binding.live = true;
    const live = await readSessionCli(entering.cwd, args).finally(() => { binding.live = false; });
    expect(live.exitCode, live.stderr).toBe(0);
    expect(live.stdout).toContain(sibling.name);
    if (format.length > 0) expect(JSON.parse(live.stdout)).toMatchObject({ ok: true,
      entering: { row: { kind: "work-unit", subject: { key: entering.name } } },
      roster: expect.arrayContaining([expect.objectContaining({ kind: "work-unit", subject: expect.objectContaining({ kind: "work-unit", key: sibling.name }) })]),
    });
    expect.soft(await readSessionCli(entering.cwd, args), args.join(" ")).toEqual(live);
  }
});

it("resolves identity once and reads one capture for the locus command", async () => {
  const f = await readSessionFixture(), entering = await claimedCheckout(f, "entering");
  const traceFile = join(f.root, "locus-trace.json");
  const output = await readSessionCli(entering.cwd, ["locus", "--json"], { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ ok: true, entering: { row: { kind: "work-unit" } } });
  const events = await readGitTrace(traceFile);
  expect.soft(events.filter(({ event, argv }) => event === "start" && argv?.includes("config")
    && (argv.includes("arc.identity") || argv.includes("user.name")))).toHaveLength(1);
  expect(tipListings(events)).toHaveLength(1);
});

it("pulls a sibling review's missing history and continues on the same store state", async () => {
  const f = await readSessionFixture(), sibling = await prepareIntegration(f);
  const args = ["locus", "--json"];
  const history = await removeLocalHistory(f);
  const version = await f.settle();
  const traceFile = join(f.root, "locus-history.json");
  const output = await readSessionCli(f.root, args, { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout), output.stdout).toMatchObject({ ok: true, roster: expect.arrayContaining([
    expect.objectContaining({ subject: expect.objectContaining({ kind: "work-unit", key: sibling.name }), context: expect.objectContaining({ kind: "resolved", sessionType: "integration" }) }),
  ]) });
  const events = await readGitTrace(traceFile);
  expect.soft(events.some(({ event, argv }) => event === "start" && argv?.includes("fetch")
    && argv.includes("--stdin"))).toBe(true);
  // The pull ends the first session, and one more opens over the pulled store.
  const fetched = events.findIndex(({ event, argv }) => event === "start" && argv?.includes("fetch") && argv.includes("--stdin"));
  const captures = tipListings(events).filter(({ argv }) => argv?.includes("--format=%(objectname) %(refname)")
    && !argv.includes("--exclude=refs/arc/history/")).map(capture => events.indexOf(capture));
  expect(fetched).toBeGreaterThan(-1);
  expect(captures.filter(at => at < fetched)).not.toHaveLength(0);
  expect(captures.filter(at => at > fetched)).toHaveLength(1);
  expect((await f.exec("git", ["show-ref", "--verify", history])).stdout).toContain(history);
  expect(await f.settle()).toBe(version);
});

it("refuses locus when the probe consumes a move and the layout returns", async () => {
  const f = await readSessionFixture(), entering = await claimedCheckout(f, "entering");
  let detected: string | undefined;
  binding.wrap = handle => ({ ...handle, store: { ...handle.store, list: async input => {
    if (detected !== undefined) return handle.store.list(input);
    success(await handle.store.read({ reference: entering.record.reference }));
    const directory = await moveReadStore(f.root, f.exec, "default");
    try {
      const version = await handle.store.version();
      if (version.status === "refused") detected = version.refusal.code;
    } finally {
      await rename(directory, `${directory}-returned`);
    }
    throw new Error("The locus inventory is unavailable.");
  } } });
  const args = ["locus", "--json"];
  const output = await readSessionCli(entering.cwd, args).finally(() => { binding.wrap = undefined; });
  expect.soft(output.exitCode).toBe(1);
  expect.soft(detected).toBe("store-moved");
  expect(JSON.parse(output.stdout)).toEqual({ mode: "locus", ok: false, error: {
    code: "store-moved", message: expect.stringMatching(/location moved.*Run the command again/iu),
  } });
  const rerun = await readSessionCli(entering.cwd, args);
  expect(rerun.exitCode, rerun.stderr).toBe(0);
  expect(JSON.parse(rerun.stdout)).toMatchObject({ ok: true, entering: { row: { kind: "work-unit" } } });
});
