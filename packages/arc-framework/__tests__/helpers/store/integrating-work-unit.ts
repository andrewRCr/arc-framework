/** seed an Integrating singleton at a claimed head for session fixtures */
import { setMetaCurrentWorkflow, setMetaState } from "../../../src/lib/active/meta-reader.js";
import { gitExec } from "../../../src/lib/io-context.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { SingletonPublicationBoundarySchema } from "../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { readSingletonPublicationReadiness } from "../../../src/scripts/review-gate/runtime/readiness-binding.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { readStoreRecord, seedStore } from "./seed-store.js";

export async function seedIntegratingSingleton(root: string, slug: string, name = "test-user") {
  const identity = SlugSchema.parse(name);
  const meta = await readStoreRecord(root, identity,
    recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })));
  const owner = meta.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const context = createReviewCompositionContext({ cwd: root, exec: gitExec, workItem: owner });
  const headSha = (await gitExec("git", ["rev-parse", "HEAD"], { cwd: root })).stdout.trim();
  const branch = (await gitExec("git", ["branch", "--show-current"], { cwd: root })).stdout.trim();
  const readiness = await readSingletonPublicationReadiness({ store: context.store, workItem: owner,
    repositoryId: await context.projectId(), inFlight: context.family.ports.inFlight });
  if (readiness.status !== "complete") throw new Error(readiness.condition);
  const boundary = SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", workUnit: slug, ownerUid: owner.uid, headSha,
    locus: "publication-claimed", readinessBinding: readiness.digest, reservation: null,
    nextAction: { kind: "continue-publication", command: `git push -u origin ${branch}`,
      interactionText: "Continue integration on the approved head." },
  });
  await seedStore(root, identity, [
    { reference: meta.reference, expected: meta.version, placement: { kind: "active" },
      content: setMetaCurrentWorkflow(setMetaState(meta.content, "Integrating"), "integrate-work-unit") },
    { reference: recordReferences["review/integration-boundary"](owner), content: JSON.stringify(boundary) },
  ]);
  return boundary;
}
