/** handoff status composes its envelope from one command-owned store capture */
import { appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { runHandlerAt } from "../helpers/handler.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { failOnSessionWrites } from "../helpers/store/read-only-session-handle.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { REF_PEER_PATH } from "../helpers/store/ref-remote.js";
import { claimedCheckout } from "../helpers/store/session-review-fixture.js";
import { SessionInitAgendaSchema } from "../../src/commands/agenda/schema.js";
import { resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createStore, type StoreHandle } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema, recordReferences } from "../../src/lib/store/identity.js";
import { LineageRecordSchema } from "../../src/lib/store/kinds/lineage/index.js";
import { writeMetaStateAtHandoff } from "../../src/lib/store/kinds/meta/bullet-writers.js";
import { bindStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { fixtureRenameProvenance, seed, success, update } from "../helpers/store/suite-tools.js";

const readOnlyHandle = failOnSessionWrites();

const binding = vi.hoisted(() => ({
  live: false,
  afterPull: undefined as (() => Promise<unknown>) | undefined,
  beforeClose: undefined as (() => Promise<void>) | undefined,
  tipListingFailure: undefined as Error | undefined,
}));
vi.mock("../../src/lib/store/default-ports.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/default-ports.js")>();
  return { ...original, createDefaultRefStorePorts: (...args: Parameters<typeof original.createDefaultRefStorePorts>) => {
    const ports = original.createDefaultRefStorePorts(...args);
    return { ...ports, rawExec: async (...input: Parameters<typeof ports.rawExec>) => {
      if (binding.tipListingFailure && input[0].includes("for-each-ref") && input[0].includes("refs/arc/")) {
        throw binding.tipListingFailure;
      }
      return ports.rawExec(...input);
    } };
  } };
});
// the CLI reloads its modules, so each case needs a handle bound to the same module instances as its consumers
beforeEach(() => vi.doMock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    if (binding.live) return { ...handle, store: original.createStore(...args) };
    const afterPull = binding.afterPull;
    if (!afterPull) return readOnlyHandle(withCloseHook(handle));
    const live = bindStoreSyncPort(original.createStore(...args));
    return readOnlyHandle(withCloseHook({ ...handle, sync: handle.wrapSync({ ...live, pull: async refs => {
      const result = await live.pull(refs);
      await afterPull();
      return result;
    } }) }));
  } };
}));

function withCloseHook(handle: StoreHandle): StoreHandle {
  return { ...handle, close: async () => {
    await binding.beforeClose?.();
    return handle.close();
  } };
}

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

function expectHandoffMove(output: Awaited<ReturnType<typeof readSessionCli>>, movement: "state" | "location", notice?: string) {
  expect.soft(output.exitCode, output.stdout).toBe(1);
  expect.soft(JSON.parse(output.stdout)).toEqual({ status: "refused", refusal: {
    code: "store-moved", class: "recoverable", condition: expect.stringContaining(`store ${movement} moved`),
    store: expect.any(String), remedy: { text: "Run the command again." },
  }, ...notice === undefined ? {} : { warnings: [expect.stringContaining(notice)] } });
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
  return { reference: record.reference, name, live, history };
}

it("prints the applied pull's conflict notice with the handoff refusal", async () => {
  const { f, entering } = await missingHandoffHistory();
  const { reference, name, history } = await publishEndAgainstLateWrite(f);
  const output = await readSessionCli(entering.cwd, handoff);
  const notice = `Ended work item ${name}`;
  expectHandoffMove(output, "state", notice);
  expect(await f.store.read({ reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  const { stdout: paths } = await f.exec("git", ["ls-tree", "-r", "--name-only", history]);
  expect(paths).toMatch(/^conflicts\/.+\.json$/mu);
  expectOnePullNotice(output, notice);
  expect(output.stdout).toContain("Inspect each retained alternative");
  expect((await rerunHandoff(f.root, entering.cwd)).stderr).not.toContain(notice);
});

function expectOnePullNotice(output: { stdout: string; stderr: string }, notice: string) {
  const combined = `${output.stdout}\n${output.stderr}`;
  expect(combined.split(notice).length - 1, combined).toBe(1);
}

it.each([
  { mode: "composite JSON", args: ["status", "--fetch", "--json"], noticesIn: "json" },
  { mode: "composite text", args: ["status", "--fetch"], noticesIn: "text" },
  { mode: "session-init JSON", args: ["status", "--session-init", "--json"], noticesIn: "json" },
  { mode: "agenda JSON", args: ["agenda", "session-init", "--errand", "--json"], noticesIn: "agenda" },
])("keeps a pull notice on a move in $mode", async ({ args, noticesIn }) => {
  const f = await readSessionFixture();
  const { history, name } = await publishEndAgainstLateWrite(f);
  const notice = `Ended work item ${name}`;
  binding.beforeClose = async () => {
    const { stdout: paths } = await f.exec("git", ["ls-tree", "-r", "--name-only", history]);
    expect(paths).toMatch(/^conflicts\/.+\.json$/mu);
    await moveReadStore(f.root, f.exec, "default");
  };
  const output = await readSessionCli(f.root, args).finally(() => { binding.beforeClose = undefined; });
  expect(output.exitCode, output.stderr).toBe(1);
  expectOnePullNotice(output, notice);
  switch (noticesIn) {
    case "json":
      expect(JSON.parse(output.stdout)).toMatchObject({ status: "refused", refusal: { code: "store-moved" },
        warnings: [expect.stringContaining(notice)] });
      break;
    case "agenda":
      expect(JSON.parse(output.stdout)).toEqual({ code: "store-moved", flags: [], row: null,
        remedy: expect.stringContaining("Run the command again.") });
      expect(output.stderr).toContain(`warning: ${notice}`);
      break;
    case "text":
      expect(output.stderr.split("\n").slice(0, 2)).toEqual([
        expect.stringContaining(`warning: ${notice}`), expect.stringContaining("Error [store-moved]"),
      ]);
  }
});

// an unclean primary checkout has no usable role, so its agenda stops
async function cleanPrimaryFixture() {
  const f = await readSessionFixture();
  await appendFile(join(f.root, ".git", "info", "exclude"), "\n.arc-fixture/\n");
  return f;
}

it("prints a pull notice beside an agenda that ends in a command", async () => {
  const f = await cleanPrimaryFixture();
  const former = await seed(f, f.reference("work-item/meta", "former"), makeMetaFixture("former"));
  success(await f.store.write({ ...update(f, former, makeMetaFixture("renamed")), provenance: fixtureRenameProvenance,
    reference: RecordReferenceSchema.parse({ ...former.reference, owner: { ...former.reference.owner, name: "renamed" } }) }));
  await seed(f, f.reference("personal/inbox"),
    `# User Inbox\n\n## Work Unit\n\n### **Follow up**\n\n- _WU_Target:_ \`${boundWorkUnitSubject(former).name}\`\n- _Id:_ \`12345678\`\n`);
  const { name } = await publishEndAgainstLateWrite(f);
  const notice = `Ended work item ${name}`, agenda = ["agenda", "session-init", "--json"];
  const output = await readSessionCli(f.root, agenda);
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout).steps.at(-1)).toMatchObject({ type: "exec", id: "user-references:apply" });
  expectOnePullNotice(output, notice);
  expect(output.stderr).toContain(`warning: ${notice}`);
  // the pull raises it once, so the agenda that follows the command has nothing left to print
  const next = await readSessionCli(f.root, agenda);
  expect(next.exitCode, next.stderr).toBe(0);
  expect(`${next.stdout}${next.stderr}`).not.toContain(notice);
});

it("prints a pull notice beside an agenda that asks before it orients", async () => {
  const f = await cleanPrimaryFixture();
  await f.exec("git", ["commit", "--allow-empty", "-m", "Advance the branch on origin"]);
  await f.exec("git", ["push", "--set-upstream", "origin", "main"]);
  await f.exec("git", ["reset", "--hard", "HEAD~1"]);
  const { name } = await publishEndAgainstLateWrite(f);
  const { agenda, stderr } = await compileAgenda(f.root);
  expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "offer", id: "worktree:pull", ask: "now" }));
  expect(stderr.split(`warning: Ended work item ${name}`)).toHaveLength(2);
});

it("prints a pull notice beside an agenda that stops without orienting", async () => {
  const f = await readSessionFixture();
  const entering = await claimedCheckout(f, "entering");
  await writeFile(resolveWorktreeMarkerPath(entering.cwd), "{");
  const { name } = await publishEndAgainstLateWrite(f);
  const { agenda, stderr } = await compileAgenda(entering.cwd);
  expect(agenda).toMatchObject({ orientation: { shape: "none" }, steps: [{ type: "render", surface: "locus" }, { type: "gate", kind: "stop" }] });
  expect(stderr.split(`warning: Ended work item ${name}`)).toHaveLength(2);
});

it("leaves a pull notice to the orientation that shows it", async () => {
  const f = await cleanPrimaryFixture();
  const { name } = await publishEndAgainstLateWrite(f);
  const notice = `Ended work item ${name}`;
  const { agenda, stderr } = await compileAgenda(f.root);
  expect(agenda.steps).toContainEqual(expect.objectContaining({ type: "note", surface: "store-sync", text: expect.stringContaining(notice) }));
  expect(stderr).not.toContain(notice);
});

async function compileAgenda(cwd: string) {
  const output = await readSessionCli(cwd, ["agenda", "session-init", "--json"]);
  expect(output.exitCode, output.stderr).toBe(0);
  return { agenda: SessionInitAgendaSchema.parse(JSON.parse(output.stdout)), stderr: output.stderr };
}

it("prints the pull notice once when composite fetch succeeds", async () => {
  const f = await readSessionFixture();
  const { name } = await publishEndAgainstLateWrite(f);
  const notice = `Ended work item ${name}`;
  const output = await readSessionCli(f.root, ["status", "--fetch", "--json"]);
  expect(output.exitCode, output.stderr).toBe(0);
  expectOnePullNotice(output, notice);
  expect(JSON.parse(output.stdout)).toMatchObject({ warnings: [{ code: "pull-notice", rendered: expect.stringContaining(notice) }] });
});

it("writes the history pull notice before propagating a failed recapture", async () => {
  const { f, entering } = await missingHandoffHistory();
  const { name } = await publishEndAgainstLateWrite(f);
  const notice = `Ended work item ${name}`;
  const failedListing = makeGitProcessError({ command: "git", args: ["for-each-ref", "refs/arc/"], exitCode: 128,
    stderr: "fatal: unable to read refs" });
  binding.afterPull = async () => { binding.tipListingFailure = failedListing; };
  const output = await runHandlerAt(entering.cwd, async () => {
    await expect(dispatchRegisteredCli(["--no-input", "--skip-projection", ...handoff])).rejects.toBe(failedListing);
    process.stderr.write("Handoff failure propagated.\n");
  }).finally(() => { binding.afterPull = undefined; binding.tipListingFailure = undefined; });
  expectOnePullNotice(output, notice);
  expect(output.stderr.trimEnd().split("\n")).toEqual([
    expect.stringContaining(`warning: ${notice}`), "Handoff failure propagated.",
  ]);
});

it("prints a history pull notice once when the store moves after recapture", async () => {
  const { f, entering } = await missingHandoffHistory();
  const { live, name } = await publishEndAgainstLateWrite(f);
  const { stdout: priorLive } = await f.exec("git", ["rev-parse", live]);
  const { stdout: priorRegistry } = await f.exec("git", ["rev-parse", registry]);
  // restore the held state before recapture so the merge's new history can be read in the same view
  binding.afterPull = async () => {
    await f.exec("git", ["update-ref", live, priorLive.trim()]);
    await f.exec("git", ["update-ref", registry, priorRegistry.trim()]);
  };
  binding.beforeClose = async () => { await moveReadStore(f.root, f.exec, "default"); };
  const output = await readSessionCli(entering.cwd, handoff).finally(() => {
    binding.afterPull = undefined;
    binding.beforeClose = undefined;
  });
  expectHandoffMove(output, "location");
  const notice = `Ended work item ${name}`;
  expectOnePullNotice(output, notice);
  expect(output.stderr.startsWith(notice)).toBe(true);
});
