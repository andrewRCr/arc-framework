/** Publication target selection carries former names into current-name evidence readers. */
import { expect, it, onTestFinished } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolvePublicationTarget } from "../../../src/handlers/lifecycle.js";
import { readCandidateRecordVersioned, writeCandidateRecord } from "../../../src/lib/work-unit/candidate-record-store.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../src/lib/kernel/index.js";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { candidateFixture } from "../../helpers/store/tracked-write-fixture.js";

it.each(["publish", "reopen"] as const)("%s carries an explicit former name into current Candidate evidence", async (verb) => {
  const h = createLifecycleHarness(); const prior = await h.seedMeta("former");
  lifecycleSuccess(await h.store.write({ action: "put", reference: { ...prior.reference,
    owner: { ...prior.reference.owner, name: SlugSchema.parse("current") } }, expected: prior.version,
    content: prior.content.replaceAll("former", "current"), placement: { kind: "active" }, provenance: { verb: "rename", lifecycleAction: "rename" } }));
  const cwd = await mkdtemp(join(tmpdir(), "arc-publication-target-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const candidate = candidateFixture("current"); await writeCandidateRecord(cwd, "current", candidate, null);
  const selected = await resolvePublicationTarget({ cwd, store: h.store }, verb, "former");
  expect(selected).toEqual({ name: "current", record: lifecycleSuccess(await h.store.read({ reference: prior.reference })) });
  expect((await readCandidateRecordVersioned(cwd, selected!.name)).record).toEqual(candidate);
});

it.each(["publish", "reopen"] as const)("%s binds an explicit slug to the generation this checkout's marker names over a live namesake", async (verb) => {
  const h = createLifecycleHarness();
  const shipped = await h.seedMeta("example", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const live = await h.seedMeta("example");
  expect(boundWorkUnitSubject(live).uid).not.toBe(boundWorkUnitSubject(shipped).uid);
  const cwd = await mkdtemp(join(tmpdir(), "arc-publication-target-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const read = async (record: typeof live) => lifecycleSuccess(await h.store.read({ reference: record.reference }));
  expect(await resolvePublicationTarget({ cwd, store: h.store }, verb, "example")).toEqual({ name: "example", record: await read(live) });
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(shipped), spawningIdentity: "test-user",
    createdAt: "2026-12-07T00:00:00Z" });
  expect(await resolvePublicationTarget({ cwd, store: h.store }, verb, "example")).toEqual({ name: "example", record: await read(shipped) });
});

it("falls back to the slug when the checkout's marker names a UID the store cannot hold", async () => {
  const h = createLifecycleHarness();
  const shipped = await h.seedMeta("example", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const live = await h.seedMeta("example");
  const cwd = await mkdtemp(join(tmpdir(), "arc-publication-target-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const subject = boundWorkUnitSubject(shipped);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: { ...subject, uid: subject.uid.toUpperCase() },
    spawningIdentity: "test-user", createdAt: "2026-12-07T00:00:00Z" });
  expect(await resolvePublicationTarget({ cwd, store: h.store }, "publish", "example"))
    .toEqual({ name: "example", record: lifecycleSuccess(await h.store.read({ reference: live.reference })) });
});
