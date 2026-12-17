/** handoff status composes its envelope from one command-owned store capture */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { failOnSessionWrites } from "../helpers/store/read-only-session-handle.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { REF_PEER_PATH } from "../helpers/store/ref-remote.js";
import { claimedCheckout } from "../helpers/store/session-review-fixture.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { LineageRecordSchema } from "../../src/lib/store/kinds/lineage/index.js";
import { writeMetaStateAtHandoff } from "../../src/lib/store/kinds/meta/bullet-writers.js";
import { bindStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const readOnlyHandle = failOnSessionWrites();

const binding = vi.hoisted(() => ({ live: false, afterPull: undefined as (() => Promise<unknown>) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    if (binding.live) return { ...handle, store: original.createStore(...args) };
    const afterPull = binding.afterPull;
    if (!afterPull) return readOnlyHandle(handle);
    const live = bindStoreSyncPort(original.createStore(...args));
    return readOnlyHandle({ ...handle, sync: handle.wrapSync({ ...live, pull: async refs => {
      const result = await live.pull(refs);
      await afterPull();
      return result;
    } }) });
  } };
});

const handoff = ["status", "--session-handoff", "--json"];
const registry = "refs/arc/project/registry";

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

async function missingHandoffHistory(heldHistory = false) {
  const f = await readSessionFixture();
  const entering = await claimedCheckout(f, "entering");
  // a completed unit can still have an integration session while its branch is unlanded
  await writeFile(join(entering.cwd, ".arc/system/arc-config.yml"), "branch.base: main\narchive.cadence: with-integration\n");
  await f.exec("git", ["commit", "-am", "Keep the integration checkout until landing"], { cwd: entering.cwd });
  const task = recordReferences["work-item/task-list"](entering.record.reference.owner);
  const tasks = success(await f.store.read({ reference: task }));
  const live = `refs/arc/work/${boundWorkUnitSubject(entering.record).uid}`;
  const { stdout: earlier } = await f.exec("git", ["rev-parse", live]);
  const open = "# Tasks\n\n### `[ ]` **1.1 Complete the change**\n";
  success(await f.store.write(update(f, tasks, open)));
  const baseline = await f.settle();
  const prior = success(await f.store.read({ reference: task }));
  success(await f.store.write(update(f, prior, open.replace("[ ]", "[x]"))));
  success(await f.store.write({ ...update(f, entering.record, writeMetaStateAtHandoff(entering.record.content, baseline)),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
  const history = live.replace("refs/arc/", "refs/arc/history/");
  await f.exec("git", ["push", "origin", `${history}:${history}`]);
  await f.exec("git", heldHistory ? ["update-ref", history, earlier] : ["update-ref", "-d", history]);
  const current = await f.settle();
  expect(await f.store.changes({ from: baseline, to: current, references: [task] })).toMatchObject({
    status: "refused", refusal: { code: "state-unresolvable", historyRefs: [history] },
  });
  return { f, entering, history, current };
}

function expectHandoffMove(output: Awaited<ReturnType<typeof readSessionCli>>, movement: "state" | "location") {
  expect.soft(output.exitCode, output.stdout).toBe(1);
  expect.soft(JSON.parse(output.stdout)).toEqual({ status: "refused", refusal: {
    code: "store-moved", class: "recoverable", condition: expect.stringContaining(`store ${movement} moved`),
    store: expect.any(String), remedy: { text: "Run the command again." },
  } });
}

async function rerunHandoff(root: string, cwd: string) {
  const traceFile = join(root, ".git", "handoff-rerun.json");
  const output = await readSessionCli(cwd, handoff, { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ restateCandidates: { ok: true, value: { tasksClosedSinceHandoff: ["1.1"] } } });
  expect((await readGitTrace(traceFile)).filter(({ event, argv }) => event === "start" && argv?.includes("fetch"))).toEqual([]);
  return output;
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
  expectHandoffMove(output, "state");
  expect((await f.exec("git", ["show-ref", "--verify", history])).stdout).toContain(history);
  expect(success(await f.store.read({ reference: inbox.reference })).content).toBe(inbox.content);
  expect(await f.settle()).not.toBe(current);
  await rerunHandoff(f.root, entering.cwd);
});

it("refuses the handoff when its pull advances an already held history ref", async () => {
  const { f, entering, history, current } = await missingHandoffHistory(true);
  const prior = (await f.exec("git", ["rev-parse", history])).stdout;
  const output = await readSessionCli(entering.cwd, handoff);
  expectHandoffMove(output, "state");
  const advanced = (await f.exec("git", ["rev-parse", history])).stdout;
  expect(advanced).not.toBe(prior);
  await f.exec("git", ["merge-base", "--is-ancestor", prior, advanced]);
  expect(await f.settle()).toBe(current);
  await rerunHandoff(f.root, entering.cwd);
});

it("refuses the handoff when the store location moves during its history pull", async () => {
  const { f, entering } = await missingHandoffHistory();
  const { stdout: remote } = await f.exec("git", ["remote", "get-url", "origin"]);
  await f.exec("git", ["push", "origin", `${registry}:${registry}`]);
  binding.afterPull = async () => {
    const directory = await moveReadStore(f.root, f.exec, "default");
    await f.exec("git", [`--git-dir=${directory}`, "remote", "add", "backing", remote]);
    await f.exec("git", [`--git-dir=${directory}`, "config", "remote.backing.arc-state", "push"]);
    await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  };
  const output = await readSessionCli(entering.cwd, handoff).finally(() => { binding.afterPull = undefined; });
  expectHandoffMove(output, "location");
  await rerunHandoff(f.root, entering.cwd);
});

async function publishEndAgainstLateWrite(f: Awaited<ReturnType<typeof readSessionFixture>>) {
  const record = await seed(f, f.reference("work-item/meta", "late-write"), makeMetaFixture("late-write"));
  const { name, uid } = boundWorkUnitSubject(record);
  const live = `refs/arc/work/${uid}`, history = `refs/arc/history/work/${uid}`;
  const peer = join(f.root, REF_PEER_PATH);
  const peerGit = (args: string[]) => f.exec("git", args, { cwd: peer });
  await peerGit(["config", "arc.identity", "test-user"]);
  await peerGit(["fetch", "--no-tags", f.root, `${live}:${live}`, `${registry}:${registry}`]);
  const store = createStore(createDefaultStorePorts({ checkoutRoot: peer }));
  const ending = success(await store.read({ reference: record.reference }));
  const late = `${record.content}\nUnpublished late write.\n`;
  success(await f.store.write(update(f, record, late)));
  const transition = recordReferences["lineage/transition"](ending.reference.owner);
  const lineage = JSON.stringify(LineageRecordSchema.parse({ schemaVersion: 2,
    origin: { name, uid }, kind: "abandon", successors: [], incoming: [] }));
  success(await store.batch({ writes: [
    { action: "put", reference: transition, expected: null, content: lineage },
    { action: "remove", reference: ending.reference, expected: ending.version },
  ], provenance: { verb: "abandon", lifecycleAction: "abandon" } }));
  const { stdout: remote } = await f.exec("git", ["remote", "get-url", "origin"]);
  await peerGit(["push", remote, `${registry}:${registry}`, `${history}:${history}`]);
  return { reference: record.reference, name, history };
}

it("prints the applied pull's conflict notice with the handoff refusal", async () => {
  const { f, entering } = await missingHandoffHistory();
  const { reference, name, history } = await publishEndAgainstLateWrite(f);
  const output = await readSessionCli(entering.cwd, handoff);
  expectHandoffMove(output, "state");
  expect(await f.store.read({ reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  const { stdout: paths } = await f.exec("git", ["ls-tree", "-r", "--name-only", history]);
  expect(paths).toMatch(/^conflicts\/.+\.json$/mu);
  const notice = `Ended work item ${name}`;
  expect.soft(output.stderr).toContain(notice);
  expect.soft(output.stderr).toContain("Inspect each retained alternative");
  expect((await rerunHandoff(f.root, entering.cwd)).stderr).not.toContain(notice);
});
