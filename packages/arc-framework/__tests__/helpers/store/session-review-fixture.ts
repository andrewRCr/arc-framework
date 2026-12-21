/** claimed checkout and review fixtures for command-session reads */
import { join } from "node:path";
import { expect } from "vitest";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../../src/lib/store/identity.js";
import { SingletonPublicationBoundarySchema } from "../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { RepositoryGitCommonStatePublisher } from "../../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore } from "../../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../../src/lib/delivery/plan.js";
import { deliveryStackPlanFixture } from "../../fixtures/delivery-plan.js";
import { boundWorkUnitSubject } from "./bound-checkout.js";
import { singletonReadinessFixture } from "./publication-fixture.js";
import { makeMetaFixture } from "../meta-fixture.js";
import { seed, success, update } from "./suite-tools.js";
import { writeFile } from "node:fs/promises";
import type { readSessionFixture } from "./read-session-cli.js";

type Fixture = Awaited<ReturnType<typeof readSessionFixture>>;

/** create a checkout with a marker bound to its store record */
export async function claimedCheckout(f: Fixture, suffix: string, integrating = false) {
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

/** prepare a completed, unlanded review checkout with its history available only on origin */
export async function prepareEndedIntegration(f: Fixture) {
  // the archive cadence keeps the completed checkout eligible for integration until landing
  await writeFile(join(f.root, ".arc/system/arc-config.yml"), "branch.base: main\narchive.cadence: with-integration\n");
  await f.exec("git", ["commit", "-am", "Configure archival with integration"]);
  const sibling = await claimedCheckout(f, "sibling", true);
  await writeFile(join(sibling.cwd, "example.txt"), "Implemented change\n");
  await f.exec("git", ["add", "example.txt"], { cwd: sibling.cwd });
  await f.exec("git", ["commit", "-m", "Implement the change"], { cwd: sibling.cwd });
  const owner = sibling.record.reference.owner, branch = `feat/${sibling.name}`;
  const { stdout: headSha } = await f.exec("git", ["rev-parse", "HEAD"], { cwd: sibling.cwd });
  const readinessBinding = await singletonReadinessFixture({ ...f, cwd: sibling.cwd, owner, repositoryId: f.projectId });
  const boundary = SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", workUnit: sibling.name, ownerUid: boundWorkUnitSubject(sibling.record).uid,
    headSha: headSha.trim(), locus: "publication-claimed", readinessBinding, reservation: null,
    nextAction: { kind: "continue-publication", command: `git push -u origin ${branch}`,
      interactionText: "Continue integration on the approved head." },
  });
  await seed(f, recordReferences["review/integration-boundary"](owner), JSON.stringify(boundary));
  // a stored plan for another unit requires the inspection to resolve current subjects through terminal lineage
  const plan = deliveryStackPlanFixture();
  const publisher = new RepositoryGitCommonStatePublisher(f.exec, f.root);
  expect(await new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec).publishCurrent(plan.planId, plan, null))
    .toMatchObject({ status: "ok" });
  const { record } = sibling;
  const baseline = await f.settle();
  success(await f.store.write({ ...update(f, record, record.content),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
  const history = `refs/arc/history/work/${boundWorkUnitSubject(record).uid}`;
  await f.exec("git", ["push", "origin", `${history}:${history}`]);
  await f.exec("git", ["update-ref", "-d", history]);
  const version = await f.settle();
  expect(await f.store.changes({ from: baseline, to: version, references: [record.reference] })).toMatchObject({ status: "refused",
    refusal: { code: "state-unresolvable", historyRefs: [history] } });
  return { sibling, history, version };
}
