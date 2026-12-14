/** A registered locus read over claimed worktrees and a real ref store. */
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { writeLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { serializeCandidateManagedRecord, createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { deliveryStackPlanFixture } from "../fixtures/delivery-plan.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { seed, success, testProvenance } from "../helpers/store/suite-tools.js";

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

type Fixture = Awaited<ReturnType<typeof readSessionFixture>>;

async function claimedCheckout(f: Fixture, suffix: string, integrating = false) {
  const reference = f.reference("work-item/meta", suffix), name = reference.owner.name;
  const branch = `feat/${name}`, cwd = join(f.root, ".arc-checkouts", name);
  await f.exec("git", ["worktree", "add", "-b", branch, cwd, "main"]);
  const record = await seed(f, reference, makeMetaFixture(name, { owner: "test-user", state: integrating ? "Integrating" : "Active",
    taskList: `tasks-${name}.md`, ...(integrating ? { currentWorkflow: "integrate-work-unit" } : {}) }),
    { kind: "active" }, { branches: [{ repository: f.projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
  await seed(f, recordReferences["work-item/task-list"](record.reference.owner), "# Tasks\n\n### `[x]` **1.1 Complete the change**\n");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(record),
    spawningIdentity: "test-user", createdAt: new Date(0).toISOString() });
  return { cwd, name, record };
}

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

async function prepareIntegration(f: Fixture) {
  const sibling = await claimedCheckout(f, "sibling", true);
  await writeFile(join(sibling.cwd, "example.txt"), "Candidate change\n");
  await f.exec("git", ["add", "example.txt"], { cwd: sibling.cwd });
  await f.exec("git", ["commit", "-m", "Implement the change"], { cwd: sibling.cwd });
  const collected = await collectGitCandidateSubject({ cwd: sibling.cwd, exec: f.exec, name: sibling.name, baseBranch: "main" });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const { subject, revision } = collected.target;
  const attestation = createCandidateAttestation({ workUnit: sibling.name, subject, baseRevision: revision,
    attestedAt: "2026-01-01T00:00:00Z", attestedBy: "test-user", verificationEvidenceRef: "test://verified" });
  const owner = sibling.record.reference.owner;
  await seed(f, recordReferences["review/candidate"](owner), serializeCandidateManagedRecord({
    schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", subject, attestation, transitions: [], lineageAttestations: [],
  }));
  const boundary = projectPublicationBoundary({ workUnit: sibling.name, branch: `feat/${sibling.name}`,
    candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest,
    changeRequest: null, reservation: null, readinessBinding: canonicalDigest({ ready: true }) }, 2);
  await seed(f, recordReferences["review/integration-boundary"](owner), JSON.stringify(boundary));
  // A stored plan for another unit requires the inspection to resolve current subjects through terminal lineage.
  const plan = deliveryStackPlanFixture();
  const publisher = new RepositoryGitCommonStatePublisher(f.exec, f.root);
  expect(await new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec).publishCurrent(plan.planId, plan, null))
    .toMatchObject({ status: "ok" });
  return sibling;
}

async function removeLocalHistory(f: Fixture) {
  const reference = f.reference("work-item/meta", "ended");
  const ended = await seed(f, reference, makeMetaFixture(reference.owner.name));
  const { uid } = boundWorkUnitSubject(ended);
  const lineage = recordReferences["lineage/transition"](ended.reference.owner);
  await seed(f, lineage, writeLineageRecord({ schemaVersion: 2, origin: { name: reference.owner.name, uid },
    kind: "abandon", successors: [], incoming: [] }));
  success(await f.store.write({ action: "remove", reference: ended.reference, expected: ended.version, provenance: testProvenance }));
  const history = `refs/arc/history/work/${uid}`;
  await f.exec("git", ["push", "origin", `${history}:${history}`]);
  await f.exec("git", ["update-ref", "-d", history]);
  expect(await f.store.history({ reference: ended.reference })).toMatchObject({ status: "refused",
    refusal: { code: "state-unresolvable", historyRefs: [history] } });
  return history;
}

it("pulls a sibling review's missing history and continues on the same store state", async () => {
  const f = await readSessionFixture(), sibling = await prepareIntegration(f);
  const args = ["locus", "--json"];
  const history = await removeLocalHistory(f);
  const version = await f.settle();
  const traceFile = join(f.root, "locus-history.json");
  const sessions = new Set<string>();
  const observe = (event: unknown) => {
    const { session } = event as DecodeEvent;
    if (session !== null) sessions.add(session);
  };
  decodeChannel.subscribe(observe);
  const output = await readSessionCli(f.root, args, { traceFile }).finally(() => decodeChannel.unsubscribe(observe));
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout), output.stdout).toMatchObject({ ok: true, roster: expect.arrayContaining([
    expect.objectContaining({ subject: expect.objectContaining({ kind: "work-unit", key: sibling.name }), context: expect.objectContaining({ kind: "resolved", sessionType: "integration" }) }),
  ]) });
  const events = await readGitTrace(traceFile);
  expect.soft(events.some(({ event, argv }) => event === "start" && argv?.includes("fetch")
    && argv.includes("--stdin"))).toBe(true);
  expect(sessions.size).toBe(2);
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
