import { expect, it, onTestFinished } from "vitest";

import { RepositoryGitCommonStatePublisher, type GitCommonStateLocation } from "../../src/lib/git-common-state.js";
import { ArchiveQuarterSchema, canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { projectReviewInFlightState, ReviewInFlightRecordSchema } from "../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { nativeReviewInFlightRecordName } from "../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { laneProgressOperationId } from "../../src/scripts/review-gate/lane-progress.js";
import { cleanTerminalReview } from "../../src/scripts/review-gate/runtime/terminal-review-cleanup.js";
import { exactOwner, terminalFlightLocation } from "../../src/scripts/review-gate/runtime/terminal-review-records.js";
import { cleanupTempDir, createTempRepo } from "../e2e/helpers.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createCountingStore } from "../helpers/store/counting-store.js";
import { seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { timeLimit } from "../helpers/time-limit.js";

const timeout = timeLimit("derived147790ms");
const identity = SlugSchema.parse("test-user");
const now = "2026-10-19T12:00:00Z";

it("clears a first clone inventory of empty lanes and the smaller next inventory", async () => {
  const root = await createTempRepo("arc-terminal-review-inventory-");
  onTestFinished(() => cleanupTempDir(root));
  const repositoryId = await seedProjectIdentity(root, identity);
  const archived = await seedStore(root, identity, Array.from({ length: 100 }, (_, index) => {
    const name = SlugSchema.parse(`archived-review-${index}`);
    const owner = OwnerIdentitySchema.parse({ type: "work-item", name });
    return { reference: recordReferences["work-item/meta"](owner),
      content: makeMetaFixture(name, { owner: identity, state: "Shipped", completed: "2026-10-19", prUrl: "https://example.test/pull/1" }),
      placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } };
  }));
  const store = createRefStore({ ...createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null }), identity: async () => identity });
  const counted = createCountingStore(store);
  const exec = makeGitExec(root);

  class InventoryPublisher extends RepositoryGitCommonStatePublisher {
    flights = 0;
    override snapshot(location: GitCommonStateLocation, prefix?: string) {
      if (location.namespace === "in-flight") this.flights += 1;
      return super.snapshot(location, prefix);
    }
  }

  async function run(rows: readonly OwnerIdentity[], lanes: number) {
    const publisher = new InventoryPublisher(exec, root);
    for (const owner of rows) {
      for (let index = 0; index < lanes; index += 1) await writeEmptyLane(publisher, repositoryId, owner, index);
    }
    counted.reset();
    const start = performance.now();
    await cleanTerminalReview({ store: counted.store, cwd: root, exec }, publisher);
    const elapsed = Math.round(performance.now() - start);
    const outcomeLists = counted.observations().filter(call => call.operation === "list" && call.input.kind === "review/outcome").length;
    console.log(JSON.stringify({ owners: rows.length, records: rows.length * lanes, elapsed, outcomeLists, flightListings: publisher.flights }));
    expect(await publisher.list(terminalFlightLocation)).toEqual([]);
  }

  const owners = archived.map(record => record.reference.owner);
  await run(owners, 4);
  await run(owners.slice(0, 3), 2);
}, timeout);

async function writeEmptyLane(publisher: RepositoryGitCommonStatePublisher, repositoryId: string, owner: OwnerIdentity, index: number) {
  if (!exactOwner(owner)) throw new Error("Expected an archived owner UID");
  const lineage = { kind: "candidate", candidateId: canonicalDigest({ index, uid: owner.uid }) } as const;
  const coordinates = { lane: "standard", headSha: "", repositoryId, lineage } as const;
  const operationId = laneProgressOperationId(coordinates);
  const state = projectReviewInFlightState({ schemaVersion: 1, semanticsVersion: "review-operation/v1",
    operationId, repositoryId, updatedAt: now, workItem: owner, kind: "lane-progress", lane: "standard",
    lineage, attempts: [], completedPasses: 0 });
  const record = ReviewInFlightRecordSchema.parse({ schemaVersion: 1, semanticsVersion: "review-in-flight/v1", operationId, version: 1, state });
  await publisher.update(terminalFlightLocation, nativeReviewInFlightRecordName(owner.uid, operationId),
    () => ({ kind: "write", content: JSON.stringify(record), result: undefined }));
}
