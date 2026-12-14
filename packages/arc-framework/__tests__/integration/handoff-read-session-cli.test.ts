/** Handoff status composes its envelope from one command-owned store capture. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { failOnSessionWrites } from "../helpers/store/read-only-session-handle.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { claimedCheckout } from "../helpers/store/session-review-fixture.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { writeMetaStateAtHandoff } from "../../src/lib/store/kinds/meta/bullet-writers.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const readOnlyHandle = failOnSessionWrites();

const binding = vi.hoisted(() => ({ live: false }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    return binding.live ? { ...handle, store: original.createStore(...args) } : readOnlyHandle(handle);
  } };
});

const handoff = ["status", "--session-handoff", "--json"];

it("prints the live handoff envelope from one store capture", async () => {
  const f = await readSessionFixture();
  const entering = await claimedCheckout(f, "entering");
  await seed(f, f.reference("personal/inbox"), "# User Inbox\n");
  binding.live = true;
  const live = await readSessionCli(entering.cwd, handoff).finally(() => { binding.live = false; });
  expect(live.exitCode, live.stderr).toBe(0);
  expect(JSON.parse(live.stdout)).toMatchObject({
    mode: "session-handoff",
    active: { ok: true, value: { path: expect.stringContaining(`meta-${entering.name}.md`) } },
    inboxState: { ok: true },
    restateCandidates: { ok: true },
  });

  const traceFile = join(f.root, ".git", "handoff-trace.json");
  expect(await readSessionCli(entering.cwd, handoff, { traceFile })).toEqual(live);
  expect(tipListings(await readGitTrace(traceFile))).toHaveLength(1);
});

async function missingHandoffHistory() {
  const f = await readSessionFixture();
  const entering = await claimedCheckout(f, "entering");
  // A completed unit can still have an integration session while its branch is unlanded.
  await writeFile(join(entering.cwd, ".arc/system/arc-config.yml"), "branch.base: main\narchive.cadence: with-integration\n");
  await f.exec("git", ["commit", "-am", "Keep the integration checkout until landing"], { cwd: entering.cwd });
  const task = recordReferences["work-item/task-list"](entering.record.reference.owner);
  const tasks = success(await f.store.read({ reference: task }));
  const open = "# Tasks\n\n### `[ ]` **1.1 Complete the change**\n";
  success(await f.store.write(update(f, tasks, open)));
  const baseline = await f.settle();
  const prior = success(await f.store.read({ reference: task }));
  success(await f.store.write(update(f, prior, open.replace("[ ]", "[x]"))));
  success(await f.store.write({ ...update(f, entering.record, writeMetaStateAtHandoff(entering.record.content, baseline)),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
  const history = `refs/arc/history/work/${boundWorkUnitSubject(entering.record).uid}`;
  await f.exec("git", ["push", "origin", `${history}:${history}`]);
  await f.exec("git", ["update-ref", "-d", history]);
  const current = await f.settle();
  expect(await f.store.changes({ from: baseline, to: current, references: [task] })).toMatchObject({
    status: "refused", refusal: { code: "state-unresolvable", historyRefs: [history] },
  });
  return { f, entering, history, current };
}

it("pulls missing handoff baseline history once and completes at the same state", async () => {
  const { f, entering, history, current } = await missingHandoffHistory();
  const traceFile = join(f.root, ".git", "handoff-history.json");
  const sessions = new Set<string>();
  const observe = (event: unknown) => {
    const { session } = event as DecodeEvent;
    if (session !== null) sessions.add(session);
  };
  decodeChannel.subscribe(observe);
  const output = await readSessionCli(entering.cwd, handoff, { traceFile }).finally(() => decodeChannel.unsubscribe(observe));
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({
    mode: "session-handoff",
    derivedLocusState: { ok: true, value: { identityDiscovery: { claims: { asOf: current } } } },
    restateCandidates: { ok: true, value: { tasksClosedSinceHandoff: ["1.1"] } },
  });
  const events = await readGitTrace(traceFile);
  expect(events.filter(({ event, argv }) => event === "start" && argv?.includes("fetch") && argv.includes("--stdin"))).toHaveLength(1);
  expect(sessions.size).toBe(2);
  expect((await f.exec("git", ["show-ref", "--verify", history])).stdout).toContain(history);
  expect(await f.settle()).toBe(current);
});

it("refuses the handoff when its history pull also changes the store state", async () => {
  const { f, entering, history, current } = await missingHandoffHistory();
  const inbox = await seed(f, f.reference("personal/inbox"), "# User Inbox\n");
  const inboxRef = "refs/arc/user/test-user/personal";
  await f.exec("git", ["push", "origin", `${inboxRef}:${inboxRef}`]);
  await f.exec("git", ["update-ref", "-d", inboxRef]);
  expect(await f.settle()).toBe(current);

  const output = await readSessionCli(entering.cwd, handoff);
  expect.soft(output.exitCode, output.stdout).toBe(1);
  expect(JSON.parse(output.stdout)).toEqual({ status: "refused", refusal: {
    code: "store-moved", class: "recoverable", condition: expect.stringMatching(/store state moved/iu),
    store: expect.any(String), remedy: { text: "Run the command again." },
  } });
  expect((await f.exec("git", ["show-ref", "--verify", history])).stdout).toContain(history);
  expect(success(await f.store.read({ reference: inbox.reference })).content).toBe(inbox.content);
  expect(await f.settle()).not.toBe(current);
  const retry = await readSessionCli(entering.cwd, handoff);
  expect(retry.exitCode, retry.stderr).toBe(0);
  expect(JSON.parse(retry.stdout)).toMatchObject({ restateCandidates: { ok: true, value: { tasksClosedSinceHandoff: ["1.1"] } } });
});
