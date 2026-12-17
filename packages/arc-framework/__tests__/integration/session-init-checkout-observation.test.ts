import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createStoreSessionProbes } from "../../src/handlers/status/store-session.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { writeMetaPause } from "../../src/lib/store/kinds/meta/writers.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { readGitTrace, readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { seed, success } from "../helpers/store/suite-tools.js";

const identity = SlugSchema.parse("test-user");
const status = ["status", "--session-init", "--json"];
type Fixture = Awaited<ReturnType<typeof readSessionFixture>>;

async function registerCheckout(fixture: Fixture, suffix: string) {
  const reference = fixture.reference("work-item/meta", suffix);
  const name = reference.owner.name;
  const branch = `feat/${name}`;
  const path = join(fixture.root, ".arc-checkouts", name);
  await fixture.exec("git", ["worktree", "add", "-b", branch, path, "main"]);
  return { reference, name, branch, path };
}

async function seedHeldUnit(fixture: Fixture, checkout: Awaited<ReturnType<typeof registerCheckout>>,
  { paused = false, unbound = false } = {}) {
  const { reference, name, branch, path } = checkout;
  const record = await seed(fixture, reference, makeMetaFixture(name, { owner: identity, taskList: `tasks-${name}.md` }),
    { kind: "active" }, { branches: [{ repository: fixture.projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
  await seed(fixture, recordReferences["work-item/task-list"](record.reference.owner), "# Tasks\n");
  if (paused) {
    const content = writeMetaPause(record.content, {
      pausedBy: identity, since: "2026-09-01T00:00:00Z", reason: "Waiting", waitsOn: null, resumeNotes: null, open: false,
    });
    success(await fixture.store.write({ ...recordPut(record, { content }), provenance: { verb: "pause", lifecycleAction: "pause" } }));
  }
  const subject = unbound ? { kind: "work-unit" as const, name } : boundWorkUnitSubject(record);
  await writeWorktreeMarker(path, { spawnedByArc: false, createdFor: subject,
    spawningIdentity: identity, createdAt: "2026-09-01T00:00:00Z" });
}

async function startSession(fixture: Fixture, traceName: string) {
  const traceFile = join(fixture.root, ".git", traceName);
  const output = await readSessionCli(fixture.root, status, { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  const listings = (await readGitTrace(traceFile)).filter(({ event, argv }) => {
    const worktree = argv?.indexOf("worktree") ?? -1;
    return event === "start" && worktree >= 0 && argv?.[worktree + 1] === "list";
  }).length;
  return { envelope: JSON.parse(output.stdout), listings };
}

it("starts one holder listing across in-flight, paused and materializable work", async () => {
  const fixture = await readSessionFixture();
  await appendFile(join(fixture.root, ".arc/system/arc-config.yml"), "session.remote_sync: disabled\n");
  const active = [await registerCheckout(fixture, "active-one"), await registerCheckout(fixture, "active-two")];
  const paused = [await registerCheckout(fixture, "paused-one"), await registerCheckout(fixture, "paused-two")];
  const baseline = await startSession(fixture, "without-units.json");
  expect(baseline.envelope).toMatchObject({
    pausedWork: { ok: true, value: { items: [] } },
    materializableWorkUnits: { ok: true, value: { candidates: [] } },
  });

  for (const checkout of active) await seedHeldUnit(fixture, checkout);
  for (const checkout of paused) await seedHeldUnit(fixture, checkout, { paused: true });
  const released = fixture.reference("work-item/meta", "released");
  await seed(fixture, released, makeMetaFixture(released.owner.name, { owner: identity, state: "Planning", currentWorkflow: "draft-design" }));
  const session = await startSession(fixture, "with-units.json");
  expect(session.envelope).toMatchObject({
    pausedWork: { ok: true, value: { items: paused.map(({ name }) => ({ slug: name })) } },
    materializableWorkUnits: { ok: true, value: { candidates: [{ name: released.owner.name }] } },
  });
  // the registered worktrees are the same in both runs. only the holder lookups have work to do now.
  expect(session.listings - baseline.listings).toBe(1);
});

function sessionProbes(fixture: Fixture, exec = fixture.exec) {
  return createStoreSessionProbes({
    cwd: fixture.root, exec, store: fixture.store, identity,
    projectId: async () => fixture.projectId, readFrame: async () => null,
    readSettings: async () => ({}), readUserInbox: async () => "",
  });
}

it("reports the same checkout for each holder in the oracle and recovery actions", async () => {
  const fixture = await readSessionFixture();
  const active = await registerCheckout(fixture, "active");
  const paused = await registerCheckout(fixture, "paused");
  await seedHeldUnit(fixture, active, { unbound: true });
  await seedHeldUnit(fixture, paused, { paused: true, unbound: true });
  const probes = sessionProbes(fixture);

  const oracle = await probes.getOracle();
  const paths = Object.fromEntries(oracle.entries.flatMap(entry => entry.kind === "work-unit" ? [[entry.name, entry.worktreePath]] : []));
  expect.soft(paths).toEqual({ [active.name]: active.path, [paused.name]: paused.path });
  const offer = await probes.materializableWorkUnits();
  expect.soft(offer.candidates).toMatchObject([{ name: active.name, actions: [
    { argv: ["arc", "materialize", active.name, "--here"], checkout: active.path },
    { argv: ["arc", "locus", "release"], checkout: active.path },
  ] }]);
  const pauses = await probes.pausedWork();
  expect(pauses.items).toMatchObject([{ slug: paused.name, actions: expect.arrayContaining([
    expect.objectContaining({ argv: ["arc", "materialize", paused.name, "--here"], checkout: paused.path }),
    expect.objectContaining({ argv: ["arc", "locus", "release"], checkout: paused.path }),
  ]) }]);
});

it("preserves the holder listing failure in each result and observes a repaired listing on retry", async () => {
  const fixture = await readSessionFixture();
  const active = await registerCheckout(fixture, "active");
  const paused = await registerCheckout(fixture, "paused");
  await seedHeldUnit(fixture, active);
  await seedHeldUnit(fixture, paused, { paused: true });
  const failure = makeGitProcessError({
    command: "git", args: ["worktree", "list", "--porcelain", "-z"], exitCode: 128, stderr: "Worktrees are unreadable",
  });
  const exec: GitExec = async (command, args, options) => {
    if (command === "git" && args[0] === "worktree" && args[1] === "list") throw failure;
    return fixture.exec(command, args, options);
  };
  const probes = sessionProbes(fixture, exec);
  const message = `${failure.message} Run again once Git lists all registered worktrees.`;
  const warnings = [active, paused].map(({ name }) => `Holder lookup failed for design unit '${name}': ${message} Repair its checkout evidence, then retry.`);

  const oracle = await probes.getOracle();
  expect.soft(oracle.entries).toEqual(expect.arrayContaining([active, paused].map(({ name }) => expect.objectContaining({
    name, marks: ["degraded", "indeterminate"],
  }))));
  expect.soft(oracle.warnings).toEqual(expect.arrayContaining(warnings.map(rendered => ({ code: "meta-read-failed", rendered }))));
  expect.soft(await probes.materializableWorkUnits()).toMatchObject({ candidates: [], warnings: expect.arrayContaining(warnings) });
  await expect.soft(probes.pausedWork()).rejects.toThrow(new Error(message));

  const recovered = sessionProbes(fixture);
  expect((await recovered.getOracle()).entries).toEqual(expect.arrayContaining([active, paused].map(({ name, path }) =>
    expect.objectContaining({ name, worktreePath: path }))));
  expect(await recovered.pausedWork()).toMatchObject({ items: [{ slug: paused.name, actions: expect.arrayContaining([
    expect.objectContaining({ argv: ["arc", "resume", paused.name] }),
  ]) }] });
});
