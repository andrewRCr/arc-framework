/** Prepare a singleton head for store-backed publication scenarios. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Store } from "../../../src/lib/store/contract.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { recordReferences, type OwnerIdentity } from "../../../src/lib/store/identity.js";
import { writeMetaDesign } from "../../../src/lib/store/kinds/meta/writers.js";
import { lifecycleSuccess } from "./lifecycle-harness.js";
import { seedCriteriaWalkAt } from "./review-launch.js";
import { recordPut } from "../../../src/lib/store/lifecycle-write.js";
import { createProjectIdentityReader } from "../../../src/lib/store/project-identity.js";
import { writeSubmissionBoundary } from "../../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../../src/scripts/review-gate/runtime/readiness-binding.js";

import { SingletonPublicationBoundarySchema } from "../../../src/lib/store/kinds/review/integration-boundary/singleton.js";

/** bind fixture publication to the current stored review progress */
export async function singletonReadinessFixture(input: {
  cwd: string; exec: GitExec; store: Store; owner: OwnerIdentity; repositoryId: string;
}) {
  const { store, owner, repositoryId } = input;
  const { family } = createReviewCompositionContext({ ...input, workItem: owner, projectId: createProjectIdentityReader(store) });
  const binding = await readSingletonPublicationReadiness({ store, workItem: owner, repositoryId, inFlight: family.ports.inFlight });
  if (binding.status !== "complete") throw new Error(binding.condition);
  return binding.digest;
}

/** Hold the exact live generation's committed head at its current readiness, its criteria walked with every read left out. */
export async function seedReadySingletonPublication(f: { cwd: string; name: string; repository: string; exec: GitExec; store: Store; live: StoreRecord }): Promise<void> {
  const live = lifecycleSuccess(await f.store.read({ reference: f.live.reference }));
  const owner = live.reference.owner, branch = `feat/${f.name}`;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  await f.exec("git", ["update-ref", "refs/remotes/origin/main", "main"]);
  await f.exec("git", ["switch", "-c", branch]);
  await writeFile(join(f.cwd, "implementation.ts"), "export const value = true;\n");
  await f.exec("git", ["add", "implementation.ts"]); await f.exec("git", ["commit", "-m", "implementation"]);
  lifecycleSuccess(await f.store.write({ action: "put", reference: recordReferences["work-item/spec"](owner), expected: null,
    content: `# ${owner.name}\n`, provenance: { verb: "fixture", lifecycleAction: "create" } }));
  lifecycleSuccess(await f.store.write({ ...recordPut(live, { content: writeMetaDesign(live.content, [`spec-${owner.name}.md`]),
    links: { branches: [{ repository: f.repository, ref: branch, linkedAs: "created", excluded: [] }] } }),
    provenance: { verb: "fixture", lifecycleAction: "link" } }));
  const headSha = (await f.exec("git", ["rev-parse", "HEAD"], { cwd: f.cwd })).stdout.trim();
  await seedCriteriaWalkAt(f.store, owner, { repositoryId: f.repository, headSha,
    skippedReads: [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "review-off" }] });
  const readinessBinding = await singletonReadinessFixture({ ...f, owner, repositoryId: f.repository });
  await writeSubmissionBoundary(f.cwd, SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", workUnit: owner.name, ownerUid: owner.uid, headSha,
    locus: "publication-ready", reservation: null, readinessBinding,
    nextAction: { kind: "publish", command: `arc publish ${owner.name} --json`, interactionText: "Publish" },
  }), null, { store: f.store, owner });
}
